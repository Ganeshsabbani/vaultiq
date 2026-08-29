// Nitro Modules' HybridObject bridge isn't ready the instant the JS bundle starts
// evaluating, so requiring this at module scope (import time) races the native
// TurboModuleManager init and throws "NitroModules Turbo/Native-Module could not
// be found". Resolving it lazily, on first actual use, avoids the race.
let recognize: typeof import('react-native-nitro-ocr').recognize | undefined;
function getRecognize() {
  if (recognize === undefined) {
    try {
      recognize = require('react-native-nitro-ocr').recognize;
    } catch (error) {
      console.warn('Nitro OCR not initialized. Fallback to mock.', error);
    }
  }
  return recognize;
}

export class OCRService {
  /**
   * Processes an image URI and returns the raw recognized text.
   * Structured field extraction happens downstream via LlamaService, which
   * handles noisy/garbled OCR output far more reliably than regex heuristics.
   * @param imageUri Local file URI from camera or gallery
   */
  static async extractText(imageUri: string): Promise<string> {
    try {
      console.log('Starting OCR on:', imageUri);

      let rawText = '';
      const recognize = getRecognize();

      if (recognize) {
        // The native resolver handles file://, content://, and bare paths itself.
        const result = await recognize(imageUri);

        if (result && result.text) {
          rawText = result.text;
        } else if (result && result.blocks) {
          rawText = result.blocks.map((b: any) => b.text).join('\n');
        }
      } else {
        // Mock OCR if native module isn't linked yet
        await new Promise(resolve => setTimeout(resolve, 1500));
        rawText = `
          BANK OF REPUBLIC
          Account Statement
          Customer: Jane Doe
          Account Type: Savings
          Date: 01/15/2026
        `;
      }

      console.log('OCR Extracted Raw Text:\n', rawText);
      return rawText;

    } catch (error) {
      console.error('OCR Extraction Error:', error);
      throw error;
    }
  }
}
