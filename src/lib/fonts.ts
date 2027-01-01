// Fair Central's brand fonts, bundled with the app (SIL Open Font License,
// assets/fonts/OFL-*.txt): Montserrat for headings, Lato for text and labels.
// Each weight is its own font file, so styles name the file (fonts.heading)
// instead of setting fontWeight.
export const fonts = {
  heading: 'Montserrat-ExtraBold',
  headingBold: 'Montserrat-Bold',
  body: 'Lato-Regular',
  bold: 'Lato-Bold',
  black: 'Lato-Black',
} as const;

export const fontFiles = {
  'Montserrat-ExtraBold': require('../../assets/fonts/Montserrat-ExtraBold.ttf'),
  'Montserrat-Bold': require('../../assets/fonts/Montserrat-Bold.ttf'),
  'Lato-Regular': require('../../assets/fonts/Lato-Regular.ttf'),
  'Lato-Bold': require('../../assets/fonts/Lato-Bold.ttf'),
  'Lato-Black': require('../../assets/fonts/Lato-Black.ttf'),
};
