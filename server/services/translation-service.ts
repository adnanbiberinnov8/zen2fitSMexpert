import Anthropic from "@anthropic-ai/sdk";
import { SupportedLanguage, languageLabels } from "../../shared/email-builder-schema.js";

const anthropic = new Anthropic({
  apiKey: process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY,
  baseURL: process.env.AI_INTEGRATIONS_ANTHROPIC_BASE_URL,
});

export async function translateHtmlTemplate(
  htmlContent: string,
  sourceLanguage: SupportedLanguage,
  targetLanguage: SupportedLanguage
): Promise<string> {
  if (!htmlContent || htmlContent.trim() === "") {
    return "";
  }

  const sourceLangName = languageLabels[sourceLanguage];
  const targetLangName = languageLabels[targetLanguage];

  // Special instruction for Serbian to use Latin alphabet
  const serbianLatinInstruction = targetLanguage === "sr" 
    ? "\n6. IMPORTANT: For Serbian, use ONLY the Latin alphabet (latinica), NOT Cyrillic script. Example: use 'Dobrodošli' not 'Добродошли'."
    : "";

  try {
    const message = await anthropic.messages.create({
      model: "claude-haiku-4-5",
      max_tokens: 8192,
      messages: [
        {
          role: "user",
          content: `You are a professional translator. Translate the following HTML email template from ${sourceLangName} to ${targetLangName}.

IMPORTANT RULES:
1. Only translate the visible text content - do NOT translate HTML tags, attributes, CSS styles, or template variables like {{variable}}
2. Preserve all HTML structure, tags, and attributes exactly as they are
3. Preserve all template variables (anything in double curly braces {{...}}) exactly as they are
4. Preserve all URLs, image paths, and link references exactly as they are
5. Return ONLY the translated HTML without any explanations or markdown formatting${serbianLatinInstruction}

HTML to translate:
${htmlContent}`
        }
      ],
    });

    const content = message.content[0];
    if (content.type === "text") {
      let result = content.text.trim();
      result = result.replace(/^```html\s*/i, "").replace(/^```\s*/i, "").replace(/\s*```$/i, "");
      return result.trim();
    }
    return htmlContent;
  } catch (error) {
    console.error("Translation error:", error);
    throw new Error(`Failed to translate content: ${error instanceof Error ? error.message : "Unknown error"}`);
  }
}

export async function translateToMultipleLanguages(
  htmlContent: string,
  sourceLanguage: SupportedLanguage,
  targetLanguages: SupportedLanguage[]
): Promise<Record<SupportedLanguage, string>> {
  const results: Record<string, string> = {};
  
  for (const targetLang of targetLanguages) {
    if (targetLang === sourceLanguage) {
      results[targetLang] = htmlContent;
    } else {
      results[targetLang] = await translateHtmlTemplate(htmlContent, sourceLanguage, targetLang);
    }
  }
  
  return results as Record<SupportedLanguage, string>;
}
