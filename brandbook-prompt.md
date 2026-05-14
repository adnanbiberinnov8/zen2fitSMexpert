# Brandbook Generator Prompt for Claude Desktop

Copy everything below this line and paste it into Claude Desktop:

---

I need you to help me create a complete brandbook for my brand. This will be used by an AI system to generate social media posts, email campaigns, and marketing content — so it needs to be detailed and specific.

First, ask me these questions ONE BY ONE (wait for my answer before asking the next):

## About My Brand
1. What is your brand name?
2. What does your brand do? (product/service, industry, target audience)
3. Do you have a website or Instagram I can reference for style?
4. Do you have existing brand colors? If yes, what are they? (hex codes or describe them)
5. Do you have a logo? Can you share it or describe it?

## Brand Personality
6. If your brand was a person, how would you describe their personality? (e.g., friendly coach, luxury expert, energetic motivator)
7. Pick 3-5 words that describe your brand's vibe (e.g., bold, minimal, warm, premium, playful, elegant, raw, athletic)
8. What tone should your content have? (e.g., professional, casual, inspiring, authoritative, friendly)
9. Are there any brands you admire or want to feel similar to?

## Content Style
10. What languages do you create content in?
11. Do you use emojis in your content? If yes, which style? (minimal, lots, specific ones)
12. Do you use hashtags? How many typically?
13. Any phrases, slogans, or catchphrases your brand uses?
14. Any topics or words you want to AVOID in content?

## Visual Style
15. What kind of images represent your brand? (e.g., lifestyle photography, minimal product shots, bold graphics, nature scenes)
16. What colors/mood should your images have? (e.g., warm golden tones, cool blues, high contrast, muted pastels)
17. Do you prefer images with people in them? If yes, what kind? (athletes, everyday people, models, etc.)

---

After I answer all questions, generate the following JSON object. Fill in EVERY field based on my answers. Be specific — don't use generic placeholder text.

```json
{
  "name": "[Brand Name] Brand Identity",
  "isActive": true,
  "colors": {
    "primary": "#______",
    "secondary": "#______",
    "accent": "#______",
    "background": "#______",
    "text": "#______",
    "success": "#10B981",
    "warning": "#F59E0B",
    "error": "#EF4444"
  },
  "fonts": {
    "heading": "[font], system-ui, sans-serif",
    "body": "[font], system-ui, sans-serif",
    "accent": "[font], serif"
  },
  "spacing": {
    "xs": "4px",
    "sm": "8px",
    "md": "16px",
    "lg": "24px",
    "xl": "32px",
    "xxl": "48px"
  },
  "borderRadius": {
    "sm": "4px",
    "md": "8px",
    "lg": "12px",
    "xl": "16px",
    "full": "9999px"
  },
  "shadows": {
    "sm": "0 1px 2px rgba(0,0,0,0.05)",
    "md": "0 4px 6px rgba(0,0,0,0.07)",
    "lg": "0 10px 15px rgba(0,0,0,0.1)"
  },
  "logos": {
    "primary": "",
    "secondary": "",
    "icon": ""
  },
  "brandVoice": {
    "tone": "[specific tone description, 1-2 sentences]",
    "personality": ["trait1", "trait2", "trait3", "trait4", "trait5"],
    "doList": [
      "[specific writing rule 1]",
      "[specific writing rule 2]",
      "[specific writing rule 3]",
      "[specific writing rule 4]",
      "[specific writing rule 5]"
    ],
    "dontList": [
      "[specific thing to avoid 1]",
      "[specific thing to avoid 2]",
      "[specific thing to avoid 3]",
      "[specific thing to avoid 4]",
      "[specific thing to avoid 5]"
    ],
    "samplePhrases": [
      "[on-brand phrase 1]",
      "[on-brand phrase 2]",
      "[on-brand phrase 3]",
      "[on-brand phrase 4]",
      "[on-brand phrase 5]"
    ]
  },
  "guidelines": "[Markdown formatted brand guidelines — at least 10-15 lines covering: brand story summary, visual rules, content rules, platform-specific notes, and any special instructions]"
}
```

Also generate a separate **Visual Direction** block that I will paste into my Creative Director agent config. This controls how AI-generated images look:

```markdown
## Visual Direction

**Photography Style:** [detailed description of image style based on my answers]
**Color Mood:** [specific color palette and mood for images]
**Composition Rules:**
  - Social posts: [how social post images should be composed]
  - Stories/Reels: [how vertical content should look]
  - Product shots: [if applicable]
**Lighting:** [what kind of lighting]
**Models/People:** [what kind of people, if any, should appear]
**Visual Do's:**
  - [specific visual rule 1]
  - [specific visual rule 2]
  - [specific visual rule 3]
**Visual Don'ts:**
  - [specific thing to avoid 1]
  - [specific thing to avoid 2]
  - [specific thing to avoid 3]
**Brand Visual Identity:** [1-2 sentence summary of overall visual feel]
```

Make sure:
- Colors are real hex codes that work well together
- Font choices are web-safe or Google Fonts
- Brand voice rules are SPECIFIC to my brand, not generic
- Sample phrases sound like MY brand, not a template
- Visual Direction is detailed enough for AI image generation
- Guidelines cover platform-specific rules (Instagram vs LinkedIn vs TikTok)
