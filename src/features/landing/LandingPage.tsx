import { BrandLogo } from '@/shared/ui/BrandLogo';
import '@/shared/ui/topBar.css';
import './landing.css';

function DataPacketIcon() {
  return <svg viewBox="0 0 32 32" fill="none" aria-hidden="true"><ellipse cx="16" cy="8" rx="10" ry="4" /><path d="M6 8v16c0 5.3 20 5.3 20 0V8M6 16c0 5.3 20 5.3 20 0" /></svg>;
}

function Arrow({ diagonal = false }: { diagonal?: boolean }) {
  return <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true"><path d={diagonal ? 'M6 18 18 6M6 6h12v12' : 'M4 12h15m-6-6 6 6-6 6'} stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

const STACK_ICONS: Record<string, string> = {
  "Kubernetes": "kubernetes",
  "AWS EKS": "amazoneks",
  "PyTorch": "pytorch",
  "CUDA": "nvidia",
  "NVIDIA DCGM": "nvidia",
  "Docker": "docker",
  "NGINX": "nginx",
  "Traefik": "traefikproxy",
  "Apache Kafka": "apachekafka",
  "PostgreSQL": "postgresql",
  "Amazon DynamoDB": "amazondynamodb",
  "Amazon S3": "amazons3",
  "HashiCorp Vault": "vault",
  "Terraform": "terraform",
  "Ansible": "ansible",
  "Argo CD": "argo",
  "GitHub Actions": "githubactions",
  "Helm": "helm",
  "Proxmox": "proxmox",
  "pfSense": "pfsense",
  "AWS Site-to-Site VPN": "amazonaws",
  "Cloudflare": "cloudflare",
  "Prometheus": "prometheus",
  "Grafana": "grafana",
  "Mimir": "grafana",
  "Loki": "grafana",
  "Tempo": "grafana",
  "Alertmanager": "prometheus",
  "OpenTelemetry": "opentelemetry",
  "Fluent Bit": "fluentbit",
  "Go": "go",
  "Gin": "gin",
  "React": "react",
  "TypeScript": "typescript",
  "Vite": "vite",
  "Python": "python"
};

const STACK_ROWS = [
  ['Kubernetes', 'AWS EKS', 'PyTorch', 'CUDA', 'NVIDIA DCGM', 'Kueue', 'MultiKueue', 'JobSet', 'Docker', 'NGINX', 'Traefik', 'Calico', 'cert-manager'],
  ['Apache Kafka', 'PostgreSQL', 'Amazon DynamoDB', 'Amazon S3', 'HashiCorp Vault', 'Terraform', 'Ansible', 'Kubespray', 'Argo CD', 'GitHub Actions', 'Helm', 'Kustomize', 'Proxmox', 'pfSense', 'AWS Site-to-Site VPN', 'Cloudflare'],
  ['Prometheus', 'Grafana', 'Mimir', 'Loki', 'Tempo', 'Alertmanager', 'OpenTelemetry', 'Fluent Bit', 'Go', 'Gin', 'React', 'TypeScript', 'Vite', 'Python'],
];

const TEAM = [
  { name: '김현수', role: 'TEAM LEAD & DATA', detail: '팀장 · 체크포인트 · Kafka · 데이터', github: 'https://github.com/hsoo3844', number: '01' },
  { name: '김성모', role: 'SCHEDULING & KUBERNETES', detail: '스케줄링 · Relocator · 쿠버네티스', github: 'https://github.com/juyeon120', number: '02' },
  { name: '노찬경', role: 'SERVICE & DELIVERY', detail: 'Frontend · Backend · CI/CD', github: 'https://github.com/nochank', number: '03' },
  { name: '박기현', role: 'INFRASTRUCTURE', detail: 'AWS · Terraform · 네트워크', github: 'https://github.com/pkh-123', number: '04' },
  { name: '이태림', role: 'OBSERVABILITY', detail: '모니터링 · 장애 신호 분류', github: 'https://github.com/So1ky', number: '05' },
  { name: '한송이', role: 'RECOVERY & KUBERNETES', detail: '장애 복구 · 쿠버네티스 · Vault', github: 'https://github.com/HANSONGYI1218', number: '06' },
];
const RECOVERY_LAYERS = [
  { title: '장애 감지', text: 'GPU·노드·학습 신호를 수집하고 원인을 확인합니다.', code: 'DETECT' },
  { title: '종료 확인', text: '이전 학습이 끝났다는 증거를 확인합니다.', code: 'VERIFY' },
  { title: '승인본 복원', text: '마지막 승인 체크포인트에서 학습 상태를 복원합니다.', code: 'RESTORE' },
  { title: '학습 재개', text: '새 세대에서 학습 step이 진행되는지 확인합니다.', code: 'RESUME' },
];

const FLOW = [
  { title: '장애 원인을 확인합니다', text: 'GPU 오류인지, 노드 문제인지, 학습 코드 문제인지 수집한 신호를 바탕으로 구분합니다.', code: 'DETECT' },
  { title: '이전 실행을 정리합니다', text: '기존 학습이 종료됐는지 확인합니다. 종료를 확인할 수 없으면 새 실행을 보류합니다.', code: 'VERIFY' },
  { title: '마지막 승인 지점부터 이어갑니다', text: '승인된 체크포인트를 복원하고, 학습이 실제로 진행되는지 확인합니다.', code: 'RESUME' },
];

export function LandingPage() {
  return <div className="landing">
    <a className="landing-skip" href="#landing-main">본문으로 건너뛰기</a>
    <header className="landing-header">
      <div className="landing-nav landing-width">
        <BrandLogo mode="dark" />
        <nav aria-label="프로젝트 협업 도구"><a href="https://devoops-team.atlassian.net/jira/software/projects/GPU/boards/1" target="_blank" rel="noopener noreferrer">Jira</a><a href="https://devoops-team.atlassian.net/wiki/spaces/GPUF" target="_blank" rel="noopener noreferrer">Confluence</a><a href="https://github.com/DevOops-Team" target="_blank" rel="noopener noreferrer">GitHub</a></nav>
        <div className="landing-nav-actions"><a href="/trainings" className="landing-nav-console">콘솔 열기 <Arrow diagonal /></a><a href="/login" className="landing-nav-login">로그인 <Arrow diagonal /></a></div>
      </div>
    </header>

    <main id="landing-main">
      <section className="landing-hero landing-width" aria-labelledby="landing-title">
        <div className="landing-hero-copy">
          <div className="landing-eyebrow"><span className="landing-signal" /> BUILT FOR THE NEXT STEP</div>
          <h1 id="landing-title">빠른 장애 감지<br /><span>신속한 학습 복구</span></h1>
          <p className="landing-hero-description">DevOops와 함께 신속한 장애 복구를 경험하세요</p>
          <p className="landing-hero-detail">멀티 클러스터 GPU 학습부터 체크포인트 기반 재개까지.<br className="landing-desktop-break" /> DevOops가 멈춘 학습을 다시 이어갑니다</p>
          <div className="landing-hero-actions"><a className="landing-button landing-button-primary" href="/trainings/new">학습 시작하기 <Arrow /></a></div>
          <div className="landing-hero-footnote"><span>GPU TRAINING</span><i /><span>CHECKPOINT</span><i /><span>FAILOVER</span></div>
        </div>
        <div className="landing-hero-art">
          <div className="landing-art-glow" />
          <div className="landing-orbit landing-orbit-one" /><div className="landing-orbit landing-orbit-two" />
          <span className="landing-art-coordinate">DEV / GPU-CORE / 001</span>
          <img className="landing-gpu-image" src="/images/devoops-gpu.svg?v=navy-20261209" width="1000" height="820" fetchPriority="high" alt="파란색 회로와 메탈 GPU 코어를 형상화한 DevOops GPU 보드 일러스트" />
          <div className="landing-art-label"><span className="landing-signal" /><div><strong>ENGINEERED TO CONTINUE</strong><span>학습의 흐름을 지키는 인프라</span></div><span className="landing-art-cross">+</span></div>
          <div className="landing-art-bottom"><span>DISTRIBUTED BY DESIGN</span><span>01 — ∞</span></div>
        </div>
      </section>

      <section className="landing-overview landing-width" aria-labelledby="overview-title">
        <div className="landing-overview-heading"><div><p className="landing-eyebrow">THE DEVOOPS PLATFORM</p><h2 id="overview-title">학습부터 복구까지, 하나의 흐름으로</h2></div><span className="landing-overview-environment">ON-PREMISE × AWS EKS</span></div>
        <div className="landing-kafka-map" aria-label="Kafka를 중심으로 상태·장애·복구 이벤트를 연결하는 프로젝트 구성도">
          <svg className="landing-kafka-connections" viewBox="0 0 1000 560" preserveAspectRatio="none" fill="none" aria-hidden="true">
            <defs><linearGradient id="kafka-route-blue" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#8bb8ee" stopOpacity="0.65" /><stop offset="1" stopColor="#5984b4" stopOpacity="0.2" /></linearGradient></defs>
            <path d="M170 90C170 235 370 92 500 225M830 90C830 235 630 92 500 225M170 400C170 265 370 360 500 225M830 400C830 265 630 360 500 225" stroke="url(#kafka-route-blue)" strokeWidth="2" />
            <circle cx="170" cy="90" r="61" stroke="#92b6df" strokeOpacity="0.15" /><circle cx="830" cy="90" r="61" stroke="#92b6df" strokeOpacity="0.15" /><circle cx="170" cy="400" r="61" stroke="#92b6df" strokeOpacity="0.15" /><circle cx="830" cy="400" r="61" stroke="#92b6df" strokeOpacity="0.15" />
          </svg>
          <div className="landing-kafka-node landing-kafka-train"><div className="landing-kafka-orb"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="/images/stack-icons.svg#pytorch" /></svg></div><div className="landing-kafka-node-copy"><span>01 / WORKLOAD</span><h3>학습 · 실행 감시</h3><p>GPU에서 학습하고<br />작업의 실행 상태를 전달합니다</p><small>Kubernetes · PyTorch · JobSet</small></div></div>
          <div className="landing-kafka-node landing-kafka-monitor"><div className="landing-kafka-orb"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="/images/stack-icons.svg#prometheus" /></svg></div><div className="landing-kafka-node-copy"><span>02 / CLASSIFY</span><h3>장애 감지 · 분류</h3><p>GPU·노드·학습 신호로<br />장애 원인을 구분합니다</p><small>DCGM · Prometheus · Classifier</small></div></div>
          <div className="landing-kafka-hub"><div className="landing-kafka-hub-orb"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="/images/stack-icons.svg#apachekafka" /></svg><strong>Apache Kafka</strong><span>EVENT BUS</span></div><p>상태 · 장애 · 복구 이벤트</p></div>
          <div className="landing-kafka-node landing-kafka-data"><div className="landing-kafka-orb landing-kafka-data-orb"><DataPacketIcon /></div><div className="landing-kafka-node-copy"><span>03 / DATA</span><h3>데이터 · 체크포인트</h3><p>이벤트를 수집하고<br />상태·증거·승인본을 관리합니다</p><small>S3 · DynamoDB · PostgreSQL</small></div></div>
          <div className="landing-kafka-node landing-kafka-recovery"><div className="landing-kafka-orb landing-kafka-recovery-orb"><svg viewBox="0 0 32 32" fill="none" aria-hidden="true"><path d="M26 14A10 10 0 0 0 8 8l-3 4m0-8v8h8M6 18a10 10 0 0 0 18 6l3-4m0 8v-8h-8" /></svg></div><div className="landing-kafka-node-copy"><span>04 / RECOVER</span><h3>안전한 장애복구</h3><p>종료 증거를 확인한 뒤<br />새 세대에서 학습을 이어갑니다</p><small>Recovery Controller · RR / ACK</small></div></div>
          <span className="landing-kafka-packet landing-kafka-packet-1"><DataPacketIcon /></span><span className="landing-kafka-packet landing-kafka-packet-2"><DataPacketIcon /></span><span className="landing-kafka-packet landing-kafka-packet-3"><DataPacketIcon /></span><span className="landing-kafka-packet landing-kafka-packet-4"><DataPacketIcon /></span>
        </div>
        <div className="landing-kafka-caption"><p><span>DATA STORAGE</span> 모델·데이터·체크포인트는 S3에 저장합니다</p><p><span>EVENT STREAM</span> Kafka는 상태·장애·복구 이벤트를 연결합니다</p><p><span>EXECUTION CONTROL</span> 스케줄링·Relocator는 RR·ACK로 안전하게 이어집니다</p></div>
      </section>

      <section id="platform" className="landing-platform landing-width landing-section" aria-labelledby="platform-title">
        <div className="landing-section-header"><div><p className="landing-eyebrow">01 / THE PLATFORM</p><h2 id="platform-title">복잡한 운영을 넘어,<br />학습에만 집중하도록</h2></div><p>모델을 올리는 순간부터 학습을 다시 이어가는 순간까지.<br />각 분야의 기술을 연결해 안정적인 학습 환경을 제공합니다.</p></div>
        <div className="landing-features">
          <article className="landing-feature"><div className="landing-feature-top"><span>01</span><svg viewBox="0 0 48 48" fill="none" aria-hidden="true"><rect x="12" y="12" width="24" height="24" rx="3" /><rect x="18" y="18" width="12" height="12" /><path d="M18 5v7m12-7v7M18 36v7m12-7v7M5 18h7m-7 12h7m24-12h7m-7 12h7" /></svg></div><p className="landing-kicker">GPU WORKLOAD SCHEDULING</p><h3>GPU 배치부터 학습 결과까지,<br />한곳에서 관리하세요.</h3><p>모델과 데이터, 학습 코드를 올리면 작업에 맞는 GPU를 찾아 배치합니다. 어디서 실행 중인지, 학습이 얼마나 진행됐는지 따로 찾아볼 필요가 없습니다.</p><div className="landing-feature-tags"><span>GPU CLUSTER</span><span>WORKLOAD SCHEDULING</span></div></article>
          <article className="landing-feature"><div className="landing-feature-top"><span>02</span><svg viewBox="0 0 48 48" fill="none" aria-hidden="true"><path d="m24 5 15 6v12c0 10-15 20-15 20S9 33 9 23V11l15-6Z" /><path d="m17 24 5 5 10-11" /></svg></div><p className="landing-kicker">APPROVED CHECKPOINTS</p><h3>중단된 학습,<br />처음부터 시작하지 않도록.</h3><p>학습 중 저장한 체크포인트를 확인하고, 복원할 수 있는 승인본을 남깁니다. 다시 실행할 때는 마지막 승인 지점부터 이어갑니다.</p><div className="landing-feature-tags"><span>S3 STORAGE</span><span>APPROVED CHECKPOINTS</span></div></article>
          <article className="landing-feature landing-feature-accent"><div className="landing-feature-top"><span>03</span><svg viewBox="0 0 48 48" fill="none" aria-hidden="true"><path d="M39 22A15 15 0 0 0 12 13L7 19m0-11v11h11M9 26a15 15 0 0 0 27 9l5-6m0 11V29H30" /></svg></div><p className="landing-kicker">EVIDENCE-BASED RECOVERY</p><h3>장애가 나면 원인을 확인하고,<br />안전하게 다시 시작합니다.</h3><p>장애 신호가 들어오면 해당 작업의 상태부터 확인합니다. 이전 실행이 끝났는지 확인한 뒤 다시 배치하고, 확인되지 않으면 복구를 보류합니다.</p><div className="landing-feature-tags"><span>FAULT CLASSIFICATION</span><span>SAFE RECOVERY</span></div></article>
        </div>
      </section>

      <section id="recovery" className="landing-recovery" aria-labelledby="recovery-title"><div className="landing-width landing-section landing-recovery-grid">
        <div><p className="landing-eyebrow">02 / RECOVERY, WITH REASON</p><h2 id="recovery-title">학습이 멈춰도,<br /><span>처음부터 다시 하지 않도록</span></h2><p className="landing-recovery-description">장애 원인을 확인하고, 이전 실행을 정리한 뒤 저장된 학습 상태에서 다시 시작합니다.</p><ol className="landing-flow">{FLOW.map((item, index) => <li key={item.code}><span className="landing-flow-index">0{index + 1}</span><div><h3>{item.title}</h3><p>{item.text}</p></div></li>)}</ol></div>
        <div className="landing-recovery-layers" aria-labelledby="recovery-layers-title">
          <div className="landing-layers-header"><span id="recovery-layers-title">SAFE RECOVERY / 4 STEPS</span><span>안전한 학습 재개</span></div>
          <ol className="landing-layers-list">
            {RECOVERY_LAYERS.map((layer, index) => <li className={`landing-layer-row landing-layer-row-${index + 1}`} key={layer.code}>
              <div className="landing-layer-label"><span>{String(index + 1).padStart(2, '0')}</span><strong>{layer.title}</strong></div>
              <div className="landing-layer-disc" aria-hidden="true">
                <svg viewBox="0 0 180 100" preserveAspectRatio="none"><defs><linearGradient id={`recovery-layer-${index}`} x1="0%" y1="0%" x2="100%" y2="100%"><stop stopColor="#e3d8ff" stopOpacity={0.94 - index * 0.12} /><stop offset="0.44" stopColor="#b695e9" stopOpacity={0.78 - index * 0.10} /><stop offset="1" stopColor="#7851b8" stopOpacity={0.34 - index * 0.04} /></linearGradient><radialGradient id={`recovery-layer-shine-${index}`} cx="28%" cy="18%" r="80%"><stop stopColor="#f3edff" stopOpacity="0.45" /><stop offset="1" stopColor="#d7bcff" stopOpacity="0" /></radialGradient></defs><ellipse cx="90" cy="49" rx="86" ry="32" fill="#9670ca" fillOpacity={0.36 - index * 0.05} /><path d="M4 43C4 85 176 85 176 43" stroke="#ab86de" strokeOpacity="0.65" strokeWidth="1.8" fill="none" /><ellipse cx="90" cy="43" rx="86" ry="32" fill={`url(#recovery-layer-${index})`} stroke="#dac9f8" strokeOpacity={0.62 - index * 0.08} strokeWidth="0.8" /><ellipse cx="90" cy="43" rx="85" ry="31" fill={`url(#recovery-layer-shine-${index})`} /></svg>
              </div>
              <div className="landing-layer-description"><p>{layer.text}</p></div>
            </li>)}
          </ol>
          <p className="landing-layers-safety"><span>HOLD</span> 이전 실행의 종료를 확인할 수 없으면 새 실행을 보류합니다</p>
        </div>
      </div></section>

      <section id="team" className="landing-team landing-width landing-section" aria-labelledby="team-title"><div className="landing-section-header"><div><p className="landing-eyebrow">03 / THE PEOPLE BEHIND THE SYSTEM</p><h2 id="team-title">여섯 개의 강점<br />하나의 DevOops</h2></div><p>서비스부터 데이터, 인프라와 복구까지.<br />각자의 역할을 넘어, 하나의 목표를 함께 완성했습니다.</p></div>
        <div className="landing-team-grid">{TEAM.map(member => <article className="landing-member" key={member.name}><div className="landing-member-top"><span className="landing-member-number">{member.number}</span><a className="landing-member-github" href={member.github} target="_blank" rel="noopener noreferrer" aria-label={`${member.name} GitHub 프로필 (새 탭)`}><svg viewBox="0 0 24 24" width="25" height="25" fill="currentColor" aria-hidden="true"><path d="M12 .297C5.37.297 0 5.67 0 12.297c0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.043-1.61-4.043-1.61-.546-1.387-1.333-1.756-1.333-1.756-1.09-.745.083-.729.083-.729 1.205.084 1.838 1.237 1.838 1.237 1.07 1.835 2.807 1.305 3.492.998.108-.776.418-1.305.762-1.605-2.665-.3-5.467-1.333-5.467-5.93 0-1.31.467-2.382 1.235-3.222-.123-.303-.535-1.523.117-3.176 0 0 1.008-.322 3.301 1.23a11.52 11.52 0 0 1 3.005-.404c1.02.005 2.045.138 3.005.404 2.292-1.552 3.298-1.23 3.298-1.23.654 1.653.242 2.873.119 3.176.77.84 1.233 1.912 1.233 3.222 0 4.609-2.807 5.625-5.479 5.922.43.372.823 1.102.823 2.222 0 1.606-.015 2.898-.015 3.293 0 .322.216.694.825.576C20.565 22.093 24 17.597 24 12.297c0-6.627-5.373-12-12-12"/></svg></a></div><p className="landing-member-role">{member.role}</p><h3>{member.name}</h3><p className="landing-member-detail">{member.detail}</p></article>)}</div>
      </section>

      <section className="landing-final landing-width" aria-labelledby="landing-final-title"><div className="landing-final-grid" aria-hidden="true" /><p className="landing-eyebrow">YOUR NEXT STEP STARTS HERE</p><h2 id="landing-final-title">GPU 학습을,<br />DevOops에서</h2><a className="landing-button landing-button-primary" href="/trainings/new">학습 시작하기 <Arrow /></a></section>
      <section className="landing-stack" aria-label="프로젝트 기술 스택">
        <div className="landing-stack-marquee">{STACK_ROWS.map((row, index) => <div className={`landing-stack-row landing-stack-row-${index + 1}`} key={index}>
          <div className="landing-stack-track">{[0, 1].map(copy => <ul className="landing-stack-group" key={copy} aria-hidden={copy === 1 ? true : undefined}>{row.map(name => <li className="landing-stack-tech" key={name}>{STACK_ICONS[name] ? <svg className="landing-stack-logo" viewBox="0 0 24 24" aria-hidden="true"><use href={`/images/stack-icons.svg#${STACK_ICONS[name]}`} /></svg> : <span className="landing-stack-dot" aria-hidden="true" />}{name}</li>)}</ul>)}</div>
        </div>)}</div>
      </section>
    </main>
    <footer className="landing-footer"><div className="landing-footer-content landing-width">
      <div className="landing-footer-main">
        <div className="landing-footer-brand"><BrandLogo mode="dark" /><p>GPU 학습부터 장애 감지와 안전한 복구까지.<br />멈춘 학습을 다시 이어가는 DevOops</p></div>
        <div className="landing-footer-links landing-footer-contact"><h3>문의 · 제휴</h3><p>비즈니스 및 협업 문의</p><a href="tel:01011111111">010-1111-1111</a><a href="mailto:devoops@gmail.com">devoops@gmail.com</a></div>
        <nav className="landing-footer-links" aria-label="프로젝트 문서"><h3>프로젝트 링크</h3><a href="https://github.com/DevOops-Team" target="_blank" rel="noopener noreferrer">GitHub <Arrow diagonal /></a><a href="https://devoops-team.atlassian.net/wiki/spaces/GPUF" target="_blank" rel="noopener noreferrer">Confluence <Arrow diagonal /></a><a href="https://devoops-team.atlassian.net/jira/software/projects/GPU/boards/1" target="_blank" rel="noopener noreferrer">Jira <Arrow diagonal /></a></nav>
        <div className="landing-footer-project"><h3>TEAM DEVOOPS</h3><p>멀티 클러스터 GPU 학습 · 장애복구 플랫폼</p><p>김현수 · 김성모 · 노찬경<br />박기현 · 이태림 · 한송이</p></div>
      </div>
      <div className="landing-footer-bottom"><p>© 2026 DevOops. All rights reserved.</p><span>GPU TRAINING. BUILT TO CONTINUE.</span><a href="https://github.com/DevOops-Team/Frontend/issues" target="_blank" rel="noopener noreferrer">사이트 문제 제보 <Arrow diagonal /></a></div>
    </div></footer>
  </div>;
}

