import { applyTheme } from '@cloudscape-design/components/theming';

const accent = { light: '#0f766e', dark: '#5eead4' };
const accentStrong = { light: '#115e59', dark: '#99f6e4' };

/** Original accent colour in place of the Cloudscape default. */
export function applyBrand() {
  applyTheme({
    theme: {
      tokens: {
        colorBackgroundButtonPrimaryDefault: accent,
        colorBackgroundButtonPrimaryHover: accentStrong,
        colorBackgroundButtonPrimaryActive: accentStrong,
        colorBorderButtonNormalDefault: accent,
        colorBorderButtonNormalHover: accentStrong,
        colorTextButtonNormalDefault: accent,
        colorTextButtonNormalHover: accentStrong,
        colorTextLinkDefault: accent,
        colorTextLinkHover: accentStrong,
        colorTextAccent: accent,
        colorBorderItemFocused: accent,
        colorBackgroundControlChecked: accent,
      },
    },
  });
}
