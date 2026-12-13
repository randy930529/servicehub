import { Platform, StyleSheet, Text, type TextProps } from 'react-native';

import { Fonts, ThemeColor, Typography } from '@/shared/constants/theme';
import { useTheme } from '@/shared/hooks/use-theme';

export type ThemedTextProps = TextProps & {
  type?: 'default' | 'title' | 'small' | 'smallBold' | 'subtitle' | 'link' | 'linkPrimary' | 'code';
  themeColor?: ThemeColor;
};

export function ThemedText({ style, type = 'default', themeColor, ...rest }: ThemedTextProps) {
  const theme = useTheme();

  return (
    <Text
      style={[
        { color: theme[themeColor ?? 'text'] },
        type === 'default' && styles.default,
        type === 'title' && styles.title,
        type === 'small' && styles.small,
        type === 'smallBold' && styles.smallBold,
        type === 'subtitle' && styles.subtitle,
        type === 'link' && styles.link,
        type === 'linkPrimary' && [styles.linkPrimary, { color: theme.brandText }],
        type === 'code' && styles.code,
        style,
      ]}
      {...rest}
    />
  );
}

/**
 * The variants are the type scale, not a second copy of it. A screen that
 * needs a heading reaches for `type="title"`; one that writes `fontSize: 34`
 * by hand is how the scale stops meaning anything.
 *
 * `linkPrimary` takes its colour at render time instead of from here: the
 * brand reads differently on a light page and a dark one, and a constant in a
 * StyleSheet cannot know which it is on.
 */
const styles = StyleSheet.create({
  small: Typography.small,
  smallBold: Typography.smallBold,
  default: Typography.body,
  title: Typography.title,
  subtitle: Typography.subtitle,
  link: {
    ...Typography.small,
    lineHeight: 30,
  },
  linkPrimary: {
    ...Typography.small,
    lineHeight: 30,
  },
  code: {
    ...Typography.caption,
    fontFamily: Fonts.mono,
    fontWeight: Platform.select({ android: '700' }) ?? '500',
  },
});
