import { Image } from 'expo-image';
import { StyleSheet } from 'react-native';

import logoMark from '../../../assets/images/logo-mark.png';
import { strings } from '../strings';

export interface AppLogoProps {
  /** Edge length in points. The artwork is square, so one number is enough. */
  size?: number;
  testID?: string;
}

/**
 * The app mark (P6). `assets/images/logo-mark.png` is the 512 RGBA rounded square from the chosen
 * logo set, so the component only sizes it. Decorative by default — the surrounding screen already
 * says what the app is — but it keeps a label so a reader that lands on it is not read an emoji-like
 * "image" with no name.
 */
export function AppLogo({ size = 96, testID = 'app-logo' }: AppLogoProps) {
  return (
    <Image
      source={logoMark}
      style={[styles.logo, { width: size, height: size, borderRadius: size * 0.22 }]}
      contentFit="contain"
      accessibilityRole="image"
      accessibilityLabel={strings.app.logoLabel}
      testID={testID}
    />
  );
}

const styles = StyleSheet.create({
  logo: { alignSelf: 'center' },
});
