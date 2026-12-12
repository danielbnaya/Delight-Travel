import { Linking } from 'react-native';
import { Txt, report } from './Ui';
import { COLORS } from '../theme/colors';

const open = url => Linking.openURL(url).catch(report);
const linkStyle = { textDecorationLine: 'underline' };

export default function PhotoCredit({ photo }) {
  if (!photo.url) return null;
  return <Txt size={10} color={COLORS.muted}>
    <Txt size={10} color={COLORS.blue} accessibilityRole="link" style={linkStyle} onPress={() => open(photo.url)}>
      {photo.author ? photo.label + ' · ' + photo.author : 'Sumber foto: ' + photo.label}
    </Txt>
    {photo.licenseUrl ? <>
      {' · '}
      <Txt size={10} color={COLORS.blue} accessibilityRole="link" style={linkStyle}
        onPress={() => open(photo.licenseUrl)}>{photo.license}</Txt>
    </> : null}
  </Txt>;
}
