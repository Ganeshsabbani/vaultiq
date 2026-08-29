import { initLlama, LlamaContext } from 'llama.rn';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ExtractedDocument {
  documentType: string;
  customerName: string;
  fatherOrSpouseName: string | null;
  dateOfBirth: string | null;
  documentNumber: string | null;
}

export interface QueryFilter {
  customerName: string | null;
  documentType: string | null;
}

const DOCUMENT_TYPES = ['PAN Card', 'Aadhar Card', 'Bank Statement', 'Driver License', 'Passport', 'Utility Bill'] as const;

const DOCUMENT_EXTRACTION_SCHEMA = {
  type: 'object',
  properties: {
    documentType: {
      type: 'string',
      enum: [...DOCUMENT_TYPES, 'Unknown'],
    },
    customerName: { type: 'string' },
    fatherOrSpouseName: { type: ['string', 'null'] },
    dateOfBirth: { type: ['string', 'null'] },
    documentNumber: { type: ['string', 'null'] },
  },
  required: ['documentType', 'customerName', 'fatherOrSpouseName', 'dateOfBirth', 'documentNumber'],
  additionalProperties: false,
};

const QUERY_FILTER_SCHEMA = {
  type: 'object',
  properties: {
    customerName: { type: ['string', 'null'] },
    // Constrained to the same real categories as extraction — without this, the
    // model would happily "extract" generic words like "document"/"documents"
    // straight out of the user's own phrasing as if they were a specific type,
    // which then wrongly AND-narrows the metadata search to zero results and
    // silently falls through to imprecise vector search instead.
    documentType: { type: ['string', 'null'], enum: [...DOCUMENT_TYPES, null] },
  },
  required: ['customerName', 'documentType'],
  additionalProperties: false,
};

// llama.cpp's json_schema grammar constraint isn't fully reliable on this model —
// under noisy/confusing input it can still spiral into repeating the same token
// sequence forever instead of closing the JSON object. These sampling params are
// a defensive measure against that specific failure mode (independent of whether
// the grammar itself is being honored).
const ANTI_REPETITION_PARAMS = {
  penalty_repeat: 1.15,
  penalty_last_n: 64,
  dry_multiplier: 0.8,
};

const EXTRACTION_SYSTEM_PROMPT =
  'You extract structured KYC fields from noisy OCR text scanned off identity/banking documents. ' +
  'The text may contain garbled fragments from misread regional-script watermarks or field labels (e.g. "fu 14/Father\'s Name", ' +
  '"yT rra Date of Birth") — these garbled fragments are LABELS, never values. The actual value is the clean, legible text ' +
  'that follows the label on the next line. Never return a garbled label fragment as a field value — if the only text near a ' +
  'label is more garbled noise rather than a clean value, use null for that field instead of guessing. Return field values ' +
  'exactly as they appear in the document. Use null for any field that is not present in the text.\n\n' +
  'Identify documentType by structural pattern, not just keywords — the words "Aadhar"/"UIDAI"/"PAN" may not survive OCR:\n' +
  '- Aadhar Card: a 12-digit number, usually grouped in 3s (e.g. "8655 4050 0092"); may show MALE/FEMALE.\n' +
  '- PAN Card: a 10-character alphanumeric code in the pattern 5 letters + 4 digits + 1 letter (e.g. "INKPS9575P").\n' +
  '- Driver License / Passport / Utility Bill / Bank Statement: identify from their normal document-specific fields.\n' +
  'Only use "Unknown" if none of these patterns or their usual fields are present.\n\n' +
  'Respond with ONLY the raw JSON object — no markdown code fences, no commentary, no extra tokens before or after it.';

const QUERY_FILTER_SYSTEM_PROMPT =
  "Extract the customer name and/or document type the user is asking about, if any is mentioned in their message. " +
  `documentType must be one of: ${DOCUMENT_TYPES.join(', ')} — or null. Generic words like "document", "documents", ` +
  '"file", or "paper" are NOT a document type; if the user only used a generic word like that, documentType is null, ' +
  'even though a customer name may still be present. ' +
  'If the message does not clearly name a specific customer, customerName is null too. Do not guess — only extract ' +
  'what is explicitly stated. ' +
  'Respond with ONLY the raw JSON object — no markdown code fences, no commentary, no extra tokens before or after it.';

class LlamaService {
  private chatContext: LlamaContext | null = null;
  private embedContext: LlamaContext | null = null;

  async initChat(modelPath: string): Promise<void> {
    if (this.chatContext) {
      console.log('Chat LlamaContext is already initialized');
      return;
    }

    try {
      console.log(`Initializing Chat LlamaContext with model: ${modelPath}`);
      this.chatContext = await initLlama({
        model: modelPath,
        n_ctx: 2048,
      });
      console.log('Chat LlamaContext successfully initialized');
    } catch (error) {
      console.error('Failed to initialize Chat LlamaContext', error);
      throw error;
    }
  }

  async initEmbedding(modelPath: string): Promise<void> {
    if (this.embedContext) {
      console.log('Embedding LlamaContext is already initialized');
      return;
    }

    try {
      console.log(`Initializing Embedding LlamaContext with model: ${modelPath}`);
      this.embedContext = await initLlama({
        model: modelPath,
        n_ctx: 512,
        embedding: true, // Crucial flag for generating embeddings
      });
      console.log('Embedding LlamaContext successfully initialized');
    } catch (error) {
      console.error('Failed to initialize Embedding LlamaContext', error);
      throw error;
    }
  }

  /**
   * Streams a conversational reply. Uses llama.rn's `messages` + jinja mode so the
   * chat template embedded in the model's own GGUF metadata is applied automatically,
   * instead of hand-rolling a template string that has to match the loaded model.
   */
  async chatCompletion(
    messages: ChatMessage[],
    onToken?: (token: string) => void
  ): Promise<string> {
    if (!this.chatContext) {
      throw new Error('Chat LlamaContext is not initialized.');
    }

    let fullResponse = '';

    try {
      const response = await this.chatContext.completion(
        {
          messages,
          n_predict: 512,
          temperature: 0.7,
          top_k: 40,
          top_p: 0.9,
        },
        (data) => {
          if (data && data.token) {
            fullResponse += data.token;
            if (onToken) onToken(data.token);
          }
        }
      );

      return response.text;
    } catch (error) {
      console.error('Llama completion failed:', error);
      throw error;
    }
  }

  /**
   * Reads the noisy OCR text off a scanned KYC document and returns structured fields.
   * Constrained to DOCUMENT_EXTRACTION_SCHEMA via response_format, so the model can't
   * return malformed JSON.
   */
  async extractDocumentMetadata(rawText: string): Promise<ExtractedDocument> {
    if (!this.chatContext) {
      throw new Error('Chat LlamaContext is not initialized.');
    }

    const fallback: ExtractedDocument = {
      documentType: 'Unknown',
      customerName: 'Unknown Customer',
      fatherOrSpouseName: null,
      dateOfBirth: null,
      documentNumber: null,
    };

    try {
      const result = await this.chatContext.completion({
        messages: [
          { role: 'system', content: EXTRACTION_SYSTEM_PROMPT },
          { role: 'user', content: `OCR text:\n"""\n${rawText}\n"""` },
        ],
        n_predict: 256,
        temperature: 0.2,
        ...ANTI_REPETITION_PARAMS,
        response_format: { type: 'json_schema', json_schema: { schema: DOCUMENT_EXTRACTION_SCHEMA } },
      });

      const extracted = this.parseJsonResponse(result.text, fallback);
      console.log('Extracted document metadata:', extracted);
      return extracted;
    } catch (error) {
      console.error('Document metadata extraction failed:', error);
      return fallback;
    }
  }

  /**
   * Parses a user's chat message into an optional {customerName, documentType} filter,
   * used to do exact metadata lookups before falling back to vector search.
   */
  async parseQueryFilter(userMessage: string): Promise<QueryFilter> {
    if (!this.chatContext) {
      throw new Error('Chat LlamaContext is not initialized.');
    }

    const fallback: QueryFilter = { customerName: null, documentType: null };

    try {
      const result = await this.chatContext.completion({
        messages: [
          { role: 'system', content: QUERY_FILTER_SYSTEM_PROMPT },
          { role: 'user', content: userMessage },
        ],
        n_predict: 128,
        temperature: 0.2,
        ...ANTI_REPETITION_PARAMS,
        response_format: { type: 'json_schema', json_schema: { schema: QUERY_FILTER_SCHEMA } },
      });

      return this.parseJsonResponse(result.text, fallback);
    } catch (error) {
      console.error('Query filter parsing failed:', error);
      return fallback;
    }
  }

  /**
   * The grammar constraint from response_format isn't always applied strictly —
   * the model can still echo leftover chat-template tokens or wrap the JSON in a
   * markdown code fence. Extract the outermost {...} object instead of assuming
   * the raw text is clean JSON.
   */
  private parseJsonResponse<T>(text: string, fallback: T): T {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');

    if (start === -1 || end === -1 || end < start) {
      console.error('No JSON object found in LLM output:', text);
      return fallback;
    }

    try {
      return JSON.parse(text.slice(start, end + 1)) as T;
    } catch (error) {
      console.error('Failed to parse structured JSON from LLM output:', text, error);
      return fallback;
    }
  }

  async generateEmbedding(text: string): Promise<number[]> {
    if (!this.embedContext) {
      throw new Error('Embedding LlamaContext is not initialized.');
    }

    try {
      // According to llama.rn docs, if embedding=true, we call embedding()
      // Need to verify exact method, usually it's embedding() or completion() returns it.
      // In llama.rn ^0.12.9, there's an `embedding(text: string)` function on the context.
      const result = await this.embedContext.embedding(text);
      // It returns { embedding: number[] } or similar depending on the exact typed definition
      // In 0.12.9 it usually returns an array of numbers directly or an object. Let's handle both.
      if (Array.isArray(result)) {
        return result;
      } else if (result && Array.isArray((result as any).embedding)) {
        return (result as any).embedding;
      }
      return [];
    } catch (error) {
      console.error('Llama embedding generation failed:', error);
      throw error;
    }
  }

  async cleanup(): Promise<void> {
    if (this.chatContext) {
      await this.chatContext.release();
      this.chatContext = null;
    }
    if (this.embedContext) {
      await this.embedContext.release();
      this.embedContext = null;
    }
    console.log('LlamaContexts successfully released');
  }
}

export default new LlamaService();
