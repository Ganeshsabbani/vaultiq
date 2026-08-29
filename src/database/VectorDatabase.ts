import { open, DB } from '@op-engineering/op-sqlite';

export interface DocumentEntry {
  id?: number;
  customerId?: number | null;
  customerName: string;
  documentType: string;
  documentNumber?: string | null;
  metadataJson?: string | null;
  rawText: string;
  fileUri: string;
  createdAt: string;
}

export interface Customer {
  id: number;
  name: string;
  phone: string | null;
  createdAt: string;
}

export interface CustomerSummary extends Customer {
  documentCount: number;
  lastDocumentAt: string | null;
}

export interface SearchResult extends DocumentEntry {
  distance: number;
}

export interface MetadataFilter {
  customerName?: string | null;
  documentType?: string | null;
}

export interface AuditEntry {
  id?: number;
  action: string;
  detail: string | null;
  createdAt: string;
}

class VectorDatabase {
  private db: DB;

  constructor() {
    // Open the SQLite database
    this.db = open({ name: 'AiVault.sqlite' });
  }

  /**
   * Initializes the database tables and sqlite-vec extension.
   */
  async init() {
    try {
      console.log('Initializing Vector Database...');

      // Load sqlite-vec extension (automatically bundled if sqliteVec: true in package.json)
      // Note: In op-sqlite 8+, vec0 is loaded automatically when the flag is enabled.
      // Let's verify by querying vec_version.
      console.log('Querying vec_version...');
      const versionResult = await this.db.execute('SELECT vec_version() as version;');
      console.log('sqlite-vec version:', versionResult.rows?.[0]?.version);

      console.log('Creating customers table...');
      await this.db.execute(`
        CREATE TABLE IF NOT EXISTS customers (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT,
          phone TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
      `);

      console.log('Creating documents metadata table...');
      await this.db.execute(`
        CREATE TABLE IF NOT EXISTS documents (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          customer_id INTEGER,
          customer_name TEXT,
          document_type TEXT,
          document_number TEXT,
          metadata_json TEXT,
          raw_text TEXT,
          file_uri TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
      `);

      // Migration for installs created before document_number/metadata_json/customer_id
      // existed. CREATE TABLE IF NOT EXISTS above is a no-op on those, so add the
      // columns here; fails harmlessly on fresh installs where they already exist.
      for (const stmt of [
        'ALTER TABLE documents ADD COLUMN document_number TEXT',
        'ALTER TABLE documents ADD COLUMN metadata_json TEXT',
        'ALTER TABLE documents ADD COLUMN customer_id INTEGER',
      ]) {
        try {
          await this.db.execute(stmt);
        } catch {
          // Column already exists.
        }
      }

      await this.backfillCustomers();

      console.log('Creating virtual vector table (vec0)...');
      // Create Vector embeddings table (using vec0 virtual table)
      // Assuming embeddings from all-MiniLM-L6-v2 are 384 dimensions
      await this.db.execute(`
        CREATE VIRTUAL TABLE IF NOT EXISTS document_embeddings USING vec0(
          document_id INTEGER PRIMARY KEY,
          embedding float[384]
        );
      `);

      console.log('Vector Database initialized successfully.');
    } catch (error) {
      console.error('Database Initialization Error:', error);
    }
  }

  /**
   * One-time migration: links any pre-existing documents (saved before the
   * customers table existed) to a customer record matched by name, so old
   * data isn't orphaned once retrieval starts relying on customer_id.
   */
  private async backfillCustomers(): Promise<void> {
    try {
      const result = await this.db.execute(
        'SELECT DISTINCT customer_name FROM documents WHERE customer_id IS NULL AND customer_name IS NOT NULL'
      );
      const rows = result.rows || [];

      for (const row of rows) {
        const name = row.customer_name as string;
        if (!name || !name.trim()) continue;

        const customer = await this.findOrCreateCustomer(name);
        await this.db.execute(
          'UPDATE documents SET customer_id = ? WHERE customer_name = ? AND customer_id IS NULL',
          [customer.id, name]
        );
      }
    } catch (error) {
      console.error('Error backfilling customers:', error);
    }
  }

  /**
   * Looks up a customer by exact (case-insensitive) name, creating one if none
   * exists. Used to resolve the review screen's chosen/typed name to a real
   * customer_id at save time.
   */
  async findOrCreateCustomer(name: string, phone?: string | null): Promise<Customer> {
    const trimmedName = name.trim();

    const existing = await this.db.execute(
      'SELECT * FROM customers WHERE LOWER(name) = ? LIMIT 1',
      [trimmedName.toLowerCase()]
    );
    const row = existing.rows?.[0];
    if (row) {
      return { id: row.id, name: row.name, phone: row.phone, createdAt: row.created_at };
    }

    const insertResult = await this.db.execute(
      'INSERT INTO customers (name, phone) VALUES (?, ?)',
      [trimmedName, phone ?? null]
    );
    return {
      id: insertResult.insertId as number,
      name: trimmedName,
      phone: phone ?? null,
      createdAt: new Date().toISOString(),
    };
  }

  /**
   * Fuzzy customer-name search, used by the review screen to suggest existing
   * customers to link a newly scanned document to, instead of creating a
   * duplicate customer record for the same person.
   */
  async searchCustomers(query: string, limit: number = 5): Promise<Customer[]> {
    if (!query.trim()) return [];

    try {
      const result = await this.db.execute(
        'SELECT * FROM customers WHERE LOWER(name) LIKE ? ORDER BY name ASC LIMIT ?',
        [`%${query.trim().toLowerCase()}%`, limit]
      );
      const rows = result.rows || [];

      return rows.map(row => ({ id: row.id, name: row.name, phone: row.phone, createdAt: row.created_at }));
    } catch (error) {
      console.error('Error searching customers:', error);
      return [];
    }
  }

  /**
   * Retrieves all customers, for a future customer list/browse screen.
   */
  async getAllCustomers(): Promise<Customer[]> {
    try {
      const result = await this.db.execute('SELECT * FROM customers ORDER BY name ASC');
      const rows = result.rows || [];

      return rows.map(row => ({ id: row.id, name: row.name, phone: row.phone, createdAt: row.created_at }));
    } catch (error) {
      console.error('Error getting customers:', error);
      return [];
    }
  }

  /**
   * Finds real customer records whose name is plainly stated in the given
   * text, by direct token matching — a more reliable signal than asking a
   * small on-device LLM to extract the name, which in testing sometimes
   * missed a name that was clearly present (e.g. returned null for "Show me
   * Vanita documents"). Grounding against actual customer records sidesteps
   * that unreliability for the common case of an exact/near-exact name mention.
   */
  async findCustomersMentionedInText(text: string): Promise<Customer[]> {
    const lowerText = text.toLowerCase();
    const allCustomers = await this.getAllCustomers();

    return allCustomers.filter(customer => {
      const nameTokens = customer.name.toLowerCase().split(/\s+/).filter(t => t.length >= 3);
      return nameTokens.some(token => {
        const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return new RegExp(`\\b${escaped}\\b`).test(lowerText);
      });
    });
  }

  /**
   * Customers with their document count and most recent scan date, for the
   * customer list screen's cards. Search-filtered when `query` is provided.
   */
  async getCustomerSummaries(query?: string): Promise<CustomerSummary[]> {
    try {
      const conditions = query?.trim() ? 'WHERE LOWER(c.name) LIKE ?' : '';
      const params = query?.trim() ? [`%${query.trim().toLowerCase()}%`] : [];

      const result = await this.db.execute(
        `SELECT
          c.id, c.name, c.phone, c.created_at,
          COUNT(d.id) as document_count,
          MAX(d.created_at) as last_document_at
        FROM customers c
        LEFT JOIN documents d ON d.customer_id = c.id
        ${conditions}
        GROUP BY c.id
        ORDER BY last_document_at DESC`,
        params
      );

      const rows = result.rows || [];

      return rows.map(row => ({
        id: row.id,
        name: row.name,
        phone: row.phone,
        createdAt: row.created_at,
        documentCount: row.document_count,
        lastDocumentAt: row.last_document_at,
      }));
    } catch (error) {
      console.error('Error getting customer summaries:', error);
      return [];
    }
  }

  /**
   * All documents belonging to one customer, for the customer detail screen.
   */
  async getDocumentsByCustomer(customerId: number): Promise<DocumentEntry[]> {
    try {
      const result = await this.db.execute(
        'SELECT * FROM documents WHERE customer_id = ? ORDER BY created_at DESC',
        [customerId]
      );
      const rows = result.rows || [];

      return rows.map(row => ({
        id: row.id,
        customerId: row.customer_id,
        customerName: row.customer_name,
        documentType: row.document_type,
        documentNumber: row.document_number,
        metadataJson: row.metadata_json,
        rawText: row.raw_text,
        fileUri: row.file_uri,
        createdAt: row.created_at,
      }));
    } catch (error) {
      console.error('Error getting documents for customer:', error);
      return [];
    }
  }

  /**
   * Inserts a document and its corresponding vector embedding.
   */
  async insertDocument(doc: DocumentEntry, embedding: number[]): Promise<number> {
    try {
      // 1. Insert Metadata
      const docResult = await this.db.execute(
        `INSERT INTO documents (customer_id, customer_name, document_type, document_number, metadata_json, raw_text, file_uri) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [doc.customerId ?? null, doc.customerName, doc.documentType, doc.documentNumber ?? null, doc.metadataJson ?? null, doc.rawText, doc.fileUri]
      );

      const documentId = docResult.insertId;

      // 2. Insert Embedding
      // Convert number[] to Float32Array and then to Buffer/Uint8Array for sqlite-vec
      // Or pass directly as JSON string depending on op-sqlite/vec0 parameter bindings.
      // op-sqlite supports passing Float32Array directly for vec0 if bound correctly.
      const float32Array = new Float32Array(embedding);

      await this.db.execute(
        `INSERT INTO document_embeddings (document_id, embedding) VALUES (?, ?)`,
        [documentId, float32Array.buffer]
      );

      console.log(`Document inserted with ID: ${documentId}`);
      return documentId;
    } catch (error) {
      console.error('Error inserting document:', error);
      throw error;
    }
  }

  /**
   * Exact/near-exact lookup by customer name and/or document type, extracted
   * from the user's chat message. This is the "metadata filtering" half of
   * retrieval — cheap and precise, tried before falling back to vector search.
   */
  async searchByMetadata(filter: MetadataFilter, limit: number = 5): Promise<DocumentEntry[]> {
    const conditions: string[] = [];
    const params: string[] = [];

    if (filter.customerName) {
      // Match each name token independently (all must be present, any order) —
      // a whole-phrase substring match fails whenever the query omits a middle
      // name the record has, e.g. "Ganesh Sabbani" vs stored "Ganesh Venkatesh
      // Sabbani". A missed match here would otherwise silently fall through to
      // vector search, which is exactly what pulled in an unrelated family
      // member's document (similar wording, wrong person) instead of failing loudly.
      const tokens = filter.customerName.trim().toLowerCase().split(/\s+/).filter(Boolean);
      tokens.forEach(token => {
        conditions.push('LOWER(customer_name) LIKE ?');
        params.push(`%${token}%`);
      });
    }
    if (filter.documentType) {
      conditions.push('LOWER(document_type) LIKE ?');
      params.push(`%${filter.documentType.toLowerCase()}%`);
    }

    if (conditions.length === 0) {
      return [];
    }

    try {
      const result = await this.db.execute(
        `SELECT * FROM documents WHERE ${conditions.join(' AND ')} ORDER BY created_at DESC LIMIT ?`,
        [...params, limit]
      );

      const rows = result.rows || [];

      return rows.map(row => ({
        id: row.id,
        customerId: row.customer_id,
        customerName: row.customer_name,
        documentType: row.document_type,
        documentNumber: row.document_number,
        metadataJson: row.metadata_json,
        rawText: row.raw_text,
        fileUri: row.file_uri,
        createdAt: row.created_at,
      }));
    } catch (error) {
      console.error('Error searching documents by metadata:', error);
      return [];
    }
  }

  /**
   * Looks up an existing document by its exact document number, so the review
   * screen can warn the agent before creating a duplicate record.
   */
  async findByDocumentNumber(documentNumber: string): Promise<DocumentEntry | null> {
    try {
      const result = await this.db.execute(
        'SELECT * FROM documents WHERE document_number = ? ORDER BY created_at DESC LIMIT 1',
        [documentNumber]
      );

      const row = result.rows?.[0];
      if (!row) return null;

      return {
        id: row.id,
        customerId: row.customer_id,
        customerName: row.customer_name,
        documentType: row.document_type,
        documentNumber: row.document_number,
        metadataJson: row.metadata_json,
        rawText: row.raw_text,
        fileUri: row.file_uri,
        createdAt: row.created_at,
      };
    } catch (error) {
      console.error('Error checking for duplicate document:', error);
      return null;
    }
  }

  /**
   * Searches for the closest documents based on the query embedding using KNN.
   */
  async searchSimilarDocuments(queryEmbedding: number[], topK: number = 3): Promise<SearchResult[]> {
    try {
      const float32Array = new Float32Array(queryEmbedding);

      // KNN search using sqlite-vec's cosine similarity or L2 distance
      const result = await this.db.execute(`
        SELECT
          d.id,
          d.customer_id,
          d.customer_name,
          d.document_type,
          d.document_number,
          d.metadata_json,
          d.raw_text,
          d.file_uri,
          d.created_at,
          vec_distance_cosine(e.embedding, ?) as distance
        FROM document_embeddings e
        JOIN documents d ON d.id = e.document_id
        ORDER BY distance ASC
        LIMIT ?
      `, [float32Array.buffer, topK]);

      const rows = result.rows || [];

      return rows.map(row => ({
        id: row.id,
        customerId: row.customer_id,
        customerName: row.customer_name,
        documentType: row.document_type,
        documentNumber: row.document_number,
        metadataJson: row.metadata_json,
        rawText: row.raw_text,
        fileUri: row.file_uri,
        createdAt: row.created_at,
        distance: row.distance
      }));
    } catch (error) {
      console.error('Error searching documents:', error);
      return [];
    }
  }

  /**
   * Records a compliance-relevant event (document saved/discarded, app unlocked, etc).
   * Creates its own table lazily so logging works regardless of whether the main
   * init() has run yet — e.g. an app-unlock event can fire before it.
   */
  async logAudit(action: string, detail?: string | null): Promise<void> {
    try {
      await this.db.execute(`
        CREATE TABLE IF NOT EXISTS audit_log (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          action TEXT,
          detail TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
      `);
      await this.db.execute(
        'INSERT INTO audit_log (action, detail) VALUES (?, ?)',
        [action, detail ?? null]
      );
    } catch (error) {
      console.error('Error logging audit entry:', error);
    }
  }

  /**
   * Retrieves recent audit entries, most recent first, for the activity log viewer.
   */
  async getAuditLog(limit: number = 100): Promise<AuditEntry[]> {
    try {
      const result = await this.db.execute(
        'SELECT * FROM audit_log ORDER BY created_at DESC LIMIT ?',
        [limit]
      );
      const rows = result.rows || [];

      return rows.map(row => ({
        id: row.id,
        action: row.action,
        detail: row.detail,
        createdAt: row.created_at,
      }));
    } catch (error) {
      console.error('Error getting audit log:', error);
      return [];
    }
  }

  /**
   * Retrieves all documents for UI display
   */
  async getAllDocuments(): Promise<DocumentEntry[]> {
    try {
      const result = await this.db.execute('SELECT * FROM documents ORDER BY created_at DESC');
      const rows = result.rows || [];

      return rows.map(row => ({
        id: row.id,
        customerId: row.customer_id,
        customerName: row.customer_name,
        documentType: row.document_type,
        documentNumber: row.document_number,
        metadataJson: row.metadata_json,
        rawText: row.raw_text,
        fileUri: row.file_uri,
        createdAt: row.created_at
      }));
    } catch (error) {
      console.error('Error getting all documents:', error);
      return [];
    }
  }
}

export default new VectorDatabase();
