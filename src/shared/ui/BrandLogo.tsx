export function BrandLogo({ mode }: { mode: 'light' | 'dark' }) {
  return <a href="/" className="site-brand" aria-label="DevOoops 홈"><img src={mode === 'dark' ? '/brand/horizontal-dark.png' : '/brand/horizontal-light.png'} alt="DevOoops!" width="2172" height="724" /></a>;
}
