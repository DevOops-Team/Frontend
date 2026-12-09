export function BrandLogo({ mode }: { mode: 'light' | 'dark' }) {
  return <a href="/" className="site-brand" aria-label="DevOops 홈"><img src={mode === 'dark' ? '/brand/horizontal-dark.png?v=devoops-corrected' : '/brand/horizontal-light.png?v=devoops-corrected'} alt="DevOops!" width="2172" height="724" /></a>;
}
