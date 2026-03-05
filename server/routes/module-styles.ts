import { Router } from 'express';
import { db } from '../db.js';
import { moduleStylesTable } from '@shared/pg-schema.js';
import { eq, and, asc } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { heroStyles, textStyles, buttonStyles, imageStyles, productGridStyles } from '../../shared/email-builder-schema.js';

const router = Router();

const universalHeroTemplate = `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: {{backgroundColor}};">
  <tr>
    <td align="center" style="padding: {{paddingTop}} {{paddingRight}} {{paddingBottom}} {{paddingLeft}};">
      <table role="presentation" width="{{containerWidth}}" cellspacing="0" cellpadding="0" border="0" style="max-width: {{containerWidth}};">
        <tr>
          <td style="{{#if heroImage}}background-image: url('{{heroImage}}'); background-size: {{backgroundSize}}; background-position: {{imagePosition}}; background-repeat: no-repeat;{{/if}} {{#if imageHeight}}min-height: {{imageHeight}};{{/if}}">
            {{#if heroImage}}
            <!--[if gte mso 9]>
            <v:rect xmlns:v="urn:schemas-microsoft-com:vml" fill="true" stroke="false" style="width:{{containerWidth}};">
            <v:fill type="frame" src="{{heroImage}}" color="{{backgroundColor}}" />
            <v:textbox inset="0,0,0,0">
            <![endif]-->
            {{/if}}
            {{#if heroImage}}{{#if showOverlay}}
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: {{overlayColor}};">
              <tr>
                <td style="padding: 40px 20px;">
            {{/if}}{{/if}}
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
              <tr>
                <td align="{{contentAlign}}">
                  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width: {{contentMaxWidth}}; margin: 0 auto;">
                    <tr>
                      <td>
                        {{#if showTags}}
                        <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin: 0 0 {{tagsMarginBottom}} 0;">
                          <tr>
                            <td align="{{tagsAlign}}">
                              <span style="display: inline-block; font-family: {{tagFontStack}}; font-size: {{tagFontSize}}; font-weight: {{tagFontWeight}}; color: {{tagTextColor}}; background-color: {{tagBgColor}}; padding: {{tagPadding}}; border-radius: {{tagBorderRadius}}; text-transform: {{tagTextTransform}}; letter-spacing: {{tagLetterSpacing}};">{{tagText}}</span>
                            </td>
                          </tr>
                        </table>
                        {{/if}}
                        {{#if showTitle}}
                        <{{titleTag}} style="margin: 0 0 {{titleMarginBottom}} 0; font-family: {{titleFontStack}}; font-size: {{titleFontSize}}; font-weight: {{titleFontWeight}}; color: {{titleColor}}; line-height: {{titleLineHeight}}; text-align: {{titleTextAlign}}; text-transform: {{titleTextTransform}}; letter-spacing: {{titleLetterSpacing}};">{{titleText}}</{{titleTag}}>
                        {{/if}}
                        {{#if showSubtitle}}
                        <p style="margin: 0 0 {{subtitleMarginBottom}} 0; font-family: {{subtitleFontStack}}; font-size: {{subtitleFontSize}}; font-weight: {{subtitleFontWeight}}; color: {{subtitleColor}}; line-height: {{subtitleLineHeight}}; text-align: {{subtitleTextAlign}};">{{subtitleText}}</p>
                        {{/if}}
                        {{#if showCounter}}
                        <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin: 0 auto {{counterMarginBottom}} auto;">
                          <tr>
                            <td align="{{counterAlign}}">
                              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="display: inline-block;">
                                <tr>
                                  <td align="center" style="background-color: {{counterUnitBgColor}}; padding: {{counterUnitPadding}}; border-radius: {{counterUnitBorderRadius}};">
                                    <table role="presentation" cellspacing="0" cellpadding="0" border="0">
                                      <tr><td style="font-family: 'TT Norms Pro', Arial, sans-serif; font-size: {{counterNumberFontSize}}; font-weight: {{counterNumberFontWeight}}; color: {{counterNumberColor}}; text-align: center;">{{counterDays}}</td></tr>
                                      <tr><td style="font-family: 'TT Norms Pro', Arial, sans-serif; font-size: {{counterLabelFontSize}}; color: {{counterLabelColor}}; text-transform: uppercase; text-align: center;">DAYS</td></tr>
                                    </table>
                                  </td>
                                  {{#if counterSeparator}}<td style="padding: 0 8px; font-size: 20px; color: {{counterNumberColor}}; vertical-align: middle;">{{counterSeparator}}</td>{{/if}}
                                  <td align="center" style="background-color: {{counterUnitBgColor}}; padding: {{counterUnitPadding}}; border-radius: {{counterUnitBorderRadius}};">
                                    <table role="presentation" cellspacing="0" cellpadding="0" border="0">
                                      <tr><td style="font-family: 'TT Norms Pro', Arial, sans-serif; font-size: {{counterNumberFontSize}}; font-weight: {{counterNumberFontWeight}}; color: {{counterNumberColor}}; text-align: center;">{{counterHours}}</td></tr>
                                      <tr><td style="font-family: 'TT Norms Pro', Arial, sans-serif; font-size: {{counterLabelFontSize}}; color: {{counterLabelColor}}; text-transform: uppercase; text-align: center;">HOURS</td></tr>
                                    </table>
                                  </td>
                                  {{#if counterSeparator}}<td style="padding: 0 8px; font-size: 20px; color: {{counterNumberColor}}; vertical-align: middle;">{{counterSeparator}}</td>{{/if}}
                                  <td align="center" style="background-color: {{counterUnitBgColor}}; padding: {{counterUnitPadding}}; border-radius: {{counterUnitBorderRadius}};">
                                    <table role="presentation" cellspacing="0" cellpadding="0" border="0">
                                      <tr><td style="font-family: 'TT Norms Pro', Arial, sans-serif; font-size: {{counterNumberFontSize}}; font-weight: {{counterNumberFontWeight}}; color: {{counterNumberColor}}; text-align: center;">{{counterMinutes}}</td></tr>
                                      <tr><td style="font-family: 'TT Norms Pro', Arial, sans-serif; font-size: {{counterLabelFontSize}}; color: {{counterLabelColor}}; text-transform: uppercase; text-align: center;">MIN</td></tr>
                                    </table>
                                  </td>
                                  {{#if counterSeparator}}<td style="padding: 0 8px; font-size: 20px; color: {{counterNumberColor}}; vertical-align: middle;">{{counterSeparator}}</td>{{/if}}
                                  <td align="center" style="background-color: {{counterUnitBgColor}}; padding: {{counterUnitPadding}}; border-radius: {{counterUnitBorderRadius}};">
                                    <table role="presentation" cellspacing="0" cellpadding="0" border="0">
                                      <tr><td style="font-family: 'TT Norms Pro', Arial, sans-serif; font-size: {{counterNumberFontSize}}; font-weight: {{counterNumberFontWeight}}; color: {{counterNumberColor}}; text-align: center;">{{counterSeconds}}</td></tr>
                                      <tr><td style="font-family: 'TT Norms Pro', Arial, sans-serif; font-size: {{counterLabelFontSize}}; color: {{counterLabelColor}}; text-transform: uppercase; text-align: center;">SEC</td></tr>
                                    </table>
                                  </td>
                                </tr>
                              </table>
                            </td>
                          </tr>
                        </table>
                        {{/if}}
                        {{#if showButton}}
                        <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin: {{buttonMarginTop}} auto {{buttonMarginBottom}} auto;">
                          <tr>
                            <td align="{{buttonAlign}}">
                              <table role="presentation" cellspacing="0" cellpadding="0" border="0">
                                <tr>
                                  <td style="border-radius: {{buttonBorderRadius}}; background-color: {{buttonBgColor}};">
                                    <a href="{{buttonUrl}}" target="_blank" style="display: inline-block; padding: {{buttonPadding}}; font-family: {{buttonFontStack}}; font-size: {{buttonFontSize}}; font-weight: {{buttonFontWeight}}; color: {{buttonTextColor}}; text-decoration: none; border-radius: {{buttonBorderRadius}}; text-transform: {{buttonTextTransform}}; letter-spacing: {{buttonLetterSpacing}};">{{buttonText}}</a>
                                  </td>
                                </tr>
                              </table>
                            </td>
                          </tr>
                        </table>
                        {{/if}}
                        {{#if showSecondaryButton}}
                        <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin: {{secondaryButtonMarginTop}} auto 0 auto;">
                          <tr>
                            <td align="{{buttonAlign}}">
                              <table role="presentation" cellspacing="0" cellpadding="0" border="0">
                                <tr>
                                  <td style="border-radius: {{secondaryButtonBorderRadius}}; background-color: {{secondaryButtonBgColor}}; {{#if secondaryButtonBorder}}border: 1px solid {{secondaryButtonBorderColor}};{{/if}}">
                                    <a href="{{secondaryButtonUrl}}" target="_blank" style="display: inline-block; padding: {{secondaryButtonPadding}}; font-family: {{secondaryButtonFontStack}}; font-size: {{secondaryButtonFontSize}}; font-weight: {{secondaryButtonFontWeight}}; color: {{secondaryButtonTextColor}}; text-decoration: none; border-radius: {{secondaryButtonBorderRadius}};">{{secondaryButtonText}}</a>
                                  </td>
                                </tr>
                              </table>
                            </td>
                          </tr>
                        </table>
                        {{/if}}
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
            </table>
            {{#if heroImage}}{{#if showOverlay}}
                </td>
              </tr>
            </table>
            {{/if}}{{/if}}
            {{#if heroImage}}
            <!--[if gte mso 9]>
            </v:textbox>
            </v:rect>
            <![endif]-->
            {{/if}}
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>`;

const defaultStyleTemplates: Record<string, Record<string, { label: string; description: string; htmlTemplate: string }>> = {
  hero: {
    universal: {
      label: 'Universal Hero',
      description: 'Flexible hero with tags, title, subtitle, counter, and buttons - supports image or color background',
      htmlTemplate: universalHeroTemplate
    }
  },
  text: {
    simple: {
      label: 'Simple',
      description: 'Basic text block',
      htmlTemplate: `<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: {{bgColor}};">
  <tr>
    <td style="padding: {{padding}}; color: {{textColor}}; font-size: {{fontSize}}; line-height: {{lineHeight}}; text-align: {{alignment}};">
      {{content}}
    </td>
  </tr>
</table>`
    },
    featured: {
      label: 'Featured',
      description: 'Highlighted text with accent border',
      htmlTemplate: `<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: {{bgColor}};">
  <tr>
    <td style="padding: {{padding}};">
      <div style="border-left: 4px solid #1E3A5F; padding-left: 20px; color: {{textColor}}; font-size: {{fontSize}}; line-height: {{lineHeight}};">
        {{content}}
      </div>
    </td>
  </tr>
</table>`
    },
    quote: {
      label: 'Quote',
      description: 'Styled quote block',
      htmlTemplate: `<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: {{bgColor}};">
  <tr>
    <td style="padding: {{padding}}; text-align: center;">
      <div style="font-size: 48px; color: #1E3A5F; line-height: 1;">"</div>
      <div style="font-style: italic; color: {{textColor}}; font-size: {{fontSize}}; line-height: {{lineHeight}}; max-width: 600px; margin: 0 auto;">
        {{content}}
      </div>
    </td>
  </tr>
</table>`
    },
    callout: {
      label: 'Callout',
      description: 'Attention-grabbing callout box',
      htmlTemplate: `<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: {{bgColor}};">
  <tr>
    <td style="padding: {{padding}};">
      <div style="background-color: #f8f9fa; border-radius: 8px; padding: 24px; color: {{textColor}}; font-size: {{fontSize}}; line-height: {{lineHeight}};">
        {{content}}
      </div>
    </td>
  </tr>
</table>`
    }
  }
};

router.get('/', async (req, res) => {
  try {
    const { moduleType } = req.query;

    const conditions = [];
    if (moduleType) {
      conditions.push(eq(moduleStylesTable.moduleType, moduleType as string));
    }

    const styles = await db
      .select()
      .from(moduleStylesTable)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(asc(moduleStylesTable.moduleType), asc(moduleStylesTable.name));

    res.json({ success: true, data: styles });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/defaults', async (req, res) => {
  try {
    const defaults = {
      hero: heroStyles.map(s => ({ name: s, label: s.charAt(0).toUpperCase() + s.slice(1) })),
      text: textStyles.map(s => ({ name: s, label: s.charAt(0).toUpperCase() + s.slice(1) })),
      button: buttonStyles.map(s => ({ name: s, label: s.charAt(0).toUpperCase() + s.slice(1) })),
      image: imageStyles.map(s => ({ name: s, label: s.charAt(0).toUpperCase() + s.slice(1).replace(/-/g, ' ') })),
      'product-grid': productGridStyles.map(s => ({ name: s, label: s.charAt(0).toUpperCase() + s.slice(1) })),
    };
    res.json({ success: true, data: defaults });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const [style] = await db
      .select()
      .from(moduleStylesTable)
      .where(eq(moduleStylesTable.id, req.params.id))
      .limit(1);

    if (!style) {
      return res.status(404).json({ success: false, error: 'Style not found' });
    }
    res.json({ success: true, data: style });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/', async (req, res) => {
  try {
    const { moduleType, name, label, htmlTemplate, isActive } = req.body;
    const normalizedName = name.toLowerCase().replace(/\s+/g, '-');

    const [existing] = await db
      .select()
      .from(moduleStylesTable)
      .where(and(eq(moduleStylesTable.moduleType, moduleType), eq(moduleStylesTable.name, normalizedName)))
      .limit(1);

    if (existing) {
      return res.status(400).json({ success: false, error: 'Style with this name already exists for this module type' });
    }

    const [style] = await db
      .insert(moduleStylesTable)
      .values({
        id: nanoid(),
        moduleType,
        name: normalizedName,
        label,
        htmlTemplate,
        isActive: isActive !== false,
      })
      .returning();

    res.json({ success: true, data: style });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.put('/:id', async (req, res) => {
  try {
    const { label, htmlTemplate, isActive } = req.body;

    const [style] = await db
      .update(moduleStylesTable)
      .set({ label, htmlTemplate, isActive, updatedAt: new Date() })
      .where(eq(moduleStylesTable.id, req.params.id))
      .returning();

    if (!style) {
      return res.status(404).json({ success: false, error: 'Style not found' });
    }

    res.json({ success: true, data: style });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const [style] = await db
      .select()
      .from(moduleStylesTable)
      .where(eq(moduleStylesTable.id, req.params.id))
      .limit(1);

    if (!style) {
      return res.status(404).json({ success: false, error: 'Style not found' });
    }
    if (style.isDefault) {
      return res.status(400).json({ success: false, error: 'Cannot delete default styles' });
    }

    await db
      .delete(moduleStylesTable)
      .where(eq(moduleStylesTable.id, req.params.id));

    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/seed-defaults', async (req, res) => {
  try {
    const seeded: any[] = [];

    for (const [moduleType, styles] of Object.entries(defaultStyleTemplates)) {
      for (const [styleName, styleData] of Object.entries(styles)) {
        const [existing] = await db
          .select()
          .from(moduleStylesTable)
          .where(and(eq(moduleStylesTable.moduleType, moduleType), eq(moduleStylesTable.name, styleName)))
          .limit(1);

        if (!existing) {
          await db
            .insert(moduleStylesTable)
            .values({
              id: nanoid(),
              moduleType,
              name: styleName,
              label: styleData.label,
              htmlTemplate: styleData.htmlTemplate,
              isDefault: true,
              isActive: true,
            });
          seeded.push({ moduleType, name: styleName });
        }
      }
    }

    res.json({ success: true, message: `Seeded ${seeded.length} default styles`, data: seeded });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/:id/duplicate', async (req, res) => {
  try {
    const [original] = await db
      .select()
      .from(moduleStylesTable)
      .where(eq(moduleStylesTable.id, req.params.id))
      .limit(1);

    if (!original) {
      return res.status(404).json({ success: false, error: 'Style not found' });
    }

    let newName = `${original.name}-copy`;
    let counter = 1;
    while (true) {
      const [exists] = await db
        .select()
        .from(moduleStylesTable)
        .where(and(eq(moduleStylesTable.moduleType, original.moduleType), eq(moduleStylesTable.name, newName)))
        .limit(1);
      if (!exists) break;
      newName = `${original.name}-copy-${counter++}`;
    }

    const [newStyle] = await db
      .insert(moduleStylesTable)
      .values({
        id: nanoid(),
        moduleType: original.moduleType,
        name: newName,
        label: `${original.label} (Copy)`,
        htmlTemplate: original.htmlTemplate,
        isDefault: false,
        isActive: true,
      })
      .returning();

    res.json({ success: true, data: newStyle });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

export default router;
