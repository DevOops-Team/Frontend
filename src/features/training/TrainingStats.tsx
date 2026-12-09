import './trainingStats.css';

export function TrainingStats({ total, completed, active }: { total: number; completed: number; active: number }) {
  const other = Math.max(0, total - completed - active);
  const completionRate = total ? Math.round(completed / total * 100) : 0;
  const activeRate = total ? Math.round(active / total * 100) : 0;
  const maximum = Math.max(completed, active, other, 1);
  return <div className="training-stats">
    <section className="training-stat training-stat-total" aria-label="전체 학습 통계">
      <div className="training-stat-heading"><span>전체 학습</span><span className="training-stat-symbol" aria-hidden="true">▦</span></div>
      <div className="training-stat-body"><div><strong className="training-stat-value">{total.toLocaleString()}<small>개</small></strong><p>등록된 모든 학습</p></div>
        <div className="training-stat-bars" aria-hidden="true">{[{label:'완료',value:completed},{label:'진행',value:active},{label:'기타',value:other}].map((item,index) => <div key={item.label}><div className="training-stat-bar-track"><span data-bar={index} style={{height:Math.max(3,item.value / maximum * 64)}} /></div><small>{item.label}</small></div>)}</div>
      </div>
      <div className="training-stat-footnote">완료 {completed} · 진행 {active} · 기타 {other}</div>
    </section>
    <section className="training-stat training-stat-completed" aria-label="완료한 학습 통계">
      <div className="training-stat-heading"><span>완료한 학습</span><span className="training-stat-symbol" aria-hidden="true">✓</span></div>
      <div className="training-stat-body"><div><strong className="training-stat-value">{completed.toLocaleString()}<small>개</small></strong><p>성공적으로 완료</p></div>
        <div className="training-stat-gauge"><svg viewBox="0 0 130 78" aria-hidden="true"><path className="training-stat-track" d="M12 65a53 53 0 0 1 106 0" pathLength="100"/><path className="training-stat-fill" d="M12 65a53 53 0 0 1 106 0" pathLength="100" strokeDasharray={completionRate + ' 100'}/></svg><span>{completionRate}<small>%</small></span></div>
      </div>
      <div className="training-stat-footnote">전체 학습 대비 완료율 {completionRate}%</div>
    </section>
    <section className="training-stat training-stat-active" aria-label="진행 중인 학습 통계">
      <div className="training-stat-heading"><span>진행 중인 학습</span><span className="training-stat-symbol" aria-hidden="true"><span className={'training-stat-loading' + (active > 0 ? ' is-active' : '')} /></span></div>
      <div className="training-stat-body"><div><strong className="training-stat-value">{active.toLocaleString()}<small>개</small></strong><p>대기 · 실행 · 복구 · 업로드</p></div>
        <div className="training-stat-ring"><svg viewBox="0 0 100 100" aria-hidden="true"><circle className="training-stat-track" cx="50" cy="50" r="39"/><circle className="training-stat-fill" cx="50" cy="50" r="39" pathLength="100" strokeDasharray={activeRate + ' 100'} transform="rotate(-90 50 50)"/></svg><span>{activeRate}<small>%</small></span></div>
      </div>
      <div className="training-stat-footnote">{active ? '현재 처리 중인 학습이 있습니다' : '현재 진행 중인 학습이 없습니다'}</div>
    </section>
  </div>;
}
