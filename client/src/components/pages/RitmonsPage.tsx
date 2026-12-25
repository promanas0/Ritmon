import { useMemo, useState } from 'react';
import type { MoveDef, PlayerSave, RitmonSpecies } from '../../types/game';
import { calcStatsForLevel, getSpeciesLearnset, resolveActiveMoveIds, xpNeededForLevel } from '../../game/battle/ritmonMath';

interface RitmonsPageProps {
  save: PlayerSave;
  ritmons: RitmonSpecies[];
  moves: MoveDef[];
  onToggleTeam: (instanceId: string) => void;
  onToggleMove?: (instanceId: string, moveId: string) => void;
  onBack: () => void;
}

export function RitmonsPage({ save, ritmons, moves, onToggleTeam, onToggleMove, onBack }: RitmonsPageProps) {
  const [tab, setTab] = useState<'owned' | 'dex'>('owned');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [selectedSpeciesId, setSelectedSpeciesId] = useState<string>(save.collection[0]?.speciesId ?? 'lilbloom');

  const speciesMap = useMemo(() => new Map(ritmons.map((r) => [r.id, r])), [ritmons]);
  const moveMap = useMemo(() => new Map(moves.map((m) => [m.id, m])), [moves]);
  const ownedBySpecies = useMemo(() => new Map(save.collection.map((c) => [c.speciesId, c])), [save.collection]);

  const baseDexRitmons = useMemo(() => ritmons.filter((r) => r.stage === 'base'), [ritmons]);

  const baseByEvoId = useMemo(() => {
    const m = new Map<string, RitmonSpecies>();
    for (const r of baseDexRitmons) {
      if (r.evolvesTo) m.set(r.evolvesTo, r);
    }
    return m;
  }, [baseDexRitmons]);

  const allTypes = useMemo(() => {
    const s = new Set<string>();
    for (const r of baseDexRitmons) for (const t of r.types) s.add(t);
    return ['ALL', ...Array.from(s).sort()];
  }, [baseDexRitmons]);

  const visibleDex = useMemo(() => {
    const q = search.trim().toLowerCase();
    return baseDexRitmons.filter((r) => {
      const evo = r.evolvesTo ? speciesMap.get(r.evolvesTo) : undefined;
      if (typeFilter !== 'ALL' && !r.types.includes(typeFilter)) return false;
      if (
        q &&
        !r.name.toLowerCase().includes(q) &&
        !(evo?.name.toLowerCase().includes(q)) &&
        !r.types.some((t) => t.toLowerCase().includes(q))
      ) {
        return false;
      }
      return true;
    });
  }, [baseDexRitmons, speciesMap, search, typeFilter]);

  const selectedSpecies = speciesMap.get(selectedSpeciesId) ?? baseDexRitmons[0] ?? ritmons[0];
  const selectedOwned = selectedSpecies ? ownedBySpecies.get(selectedSpecies.id) : undefined;
  const selectedEquipped = selectedOwned ? save.activeTeamIds.includes(selectedOwned.instanceId) : false;

  const inspectLevel = selectedOwned?.level ?? (selectedSpecies?.stage === 'evolved' ? 50 : 5);
  const inspectUpgraded = Boolean(selectedOwned?.isUpgraded || selectedSpecies?.stage === 'evolved' || inspectLevel >= 50);
  const scaledStats = selectedSpecies ? calcStatsForLevel(selectedSpecies, inspectLevel, inspectUpgraded) : null;
  const learnset = selectedSpecies ? getSpeciesLearnset(selectedSpecies) : [];
  const activeMoveIds = selectedOwned && selectedSpecies ? resolveActiveMoveIds(selectedOwned, selectedSpecies) : [];
  const evoSpecies = selectedSpecies?.evolvesTo ? speciesMap.get(selectedSpecies.evolvesTo) : undefined;
  const evoStatsLv50 = evoSpecies ? calcStatsForLevel(evoSpecies, 50, true) : null;
  const preEvoBase = selectedSpecies ? baseByEvoId.get(selectedSpecies.id) : undefined;

  return (
    <div className="subpage-shell">
      <header className="subpage-header">
        <button type="button" className="rpg-btn rpg-btn--gold" onClick={onBack}>
          ← Back to Lobby
        </button>
        <h1 className="subpage-title">Ritmon Collection &amp; Battle Team</h1>
        <span className="panel-badge">ACTIVE TEAM: {save.activeTeamIds.length}/3</span>
      </header>

      <main className="subpage-grid subpage-grid--ritmons">
        {/* Left: Team bar + Owned / All 70 Dex grid */}
        <section className="lobby-panel" style={{ minBlockSize: 0 }}>
          <div className="ritmon-toolbar">
            <div className="auth-tabs" style={{ maxInlineSize: '300px' }}>
              <button type="button" className="auth-tab" aria-selected={tab === 'owned'} onClick={() => setTab('owned')}>
                My Ritmons ({save.collection.length})
              </button>
              <button type="button" className="auth-tab" aria-selected={tab === 'dex'} onClick={() => setTab('dex')}>
                Full Dex ({baseDexRitmons.length})
              </button>
            </div>

            {tab === 'dex' && (
              <div className="ritmon-filters">
                <input
                  type="search"
                  className="name-input"
                  placeholder="Search Ritmon or type..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <select
                  aria-label="Filter by element type"
                  className="name-input"
                  style={{ maxInlineSize: '140px' }}
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                >
                  {allTypes.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Active 3-Slot Strip */}
          <div className="team-slots">
            {[0, 1, 2].map((idx) => {
              const instId = save.activeTeamIds[idx];
              const inst = save.collection.find((c) => c.instanceId === instId);
              const sp = inst ? speciesMap.get(inst.speciesId) : undefined;
              return (
                <button
                  key={idx}
                  type="button"
                  className={`team-slot ${inst ? 'team-slot--filled' : ''}`}
                  onClick={() => sp && setSelectedSpeciesId(sp.id)}
                >
                  {inst && sp ? (
                    <>
                      <img
                        src={`/${sp.overworldSprite.replace(/^public\//, '')}`}
                        alt={sp.name}
                        width={36}
                        height={36}
                        className="pixel-art"
                      />
                      <span className="team-slot-name">
                        {idx === 0 ? '★ #1 LEAD: ' : `#${idx + 1}: `}
                        {sp.name}
                      </span>
                      <span className="team-slot-lv">
                        Lv.{inst.level} · HP {inst.currentHp}/{inst.maxHp}
                      </span>
                      <div className="exp-bar-track" style={{ inlineSize: '90%', marginTop: '0.15rem' }}>
                        <div
                          className="exp-bar-fill"
                          style={{ inlineSize: `${Math.min(100, Math.round((inst.xp / Math.max(1, xpNeededForLevel(inst.level))) * 100))}%` }}
                        />
                      </div>
                      <span className="hud-sub" style={{ fontSize: '0.62rem', color: '#7dd3fc' }}>
                        EXP {inst.xp}/{xpNeededForLevel(inst.level)}
                      </span>
                    </>
                  ) : (
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Slot {idx + 1} · Empty</span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="collection-grid ritmon-scroll-grid">
            {(tab === 'owned'
              ? save.collection.map((inst) => ({ inst, sp: speciesMap.get(inst.speciesId), ownedEvo: undefined }))
              : visibleDex.map((sp) => ({
                  inst: ownedBySpecies.get(sp.id),
                  ownedEvo: sp.evolvesTo ? ownedBySpecies.get(sp.evolvesTo) : undefined,
                  sp,
                }))
            ).map(({ inst, ownedEvo, sp }) => {
              if (!sp) return null;
              const activeInst = inst ?? ownedEvo;
              const isSelected = selectedSpecies?.id === sp.id || (sp.evolvesTo && selectedSpecies?.id === sp.evolvesTo);
              const equipped = activeInst ? save.activeTeamIds.includes(activeInst.instanceId) : false;
              const displaySp = tab === 'dex' && !inst && ownedEvo ? (speciesMap.get(ownedEvo.speciesId) ?? sp) : sp;
              return (
                <button
                  key={inst ? inst.instanceId : sp.id}
                  type="button"
                  className={`ritmon-card ${equipped ? 'ritmon-card--equipped' : ''} ${isSelected ? 'ritmon-card--focused' : ''}`}
                  onClick={() => setSelectedSpeciesId(tab === 'dex' ? sp.id : displaySp.id)}
                >
                  <img
                    src={`/${displaySp.battleSprite.replace(/^public\//, '')}`}
                    alt={displaySp.name}
                    width={64}
                    height={64}
                    className="pixel-art"
                  />
                  <strong>
                    #{String(sp.dex).padStart(2, '0')} {displaySp.name}
                  </strong>
                  <div style={{ display: 'flex', gap: '0.25rem', flexWrap: 'wrap', justifyContent: 'center' }}>
                    {displaySp.types.map((t) => (
                      <span key={t} className="type-chip">
                        {t}
                      </span>
                    ))}
                  </div>
                  <span style={{ fontSize: '0.7rem', color: equipped ? '#86efac' : ownedEvo ? '#fde047' : 'var(--text-muted)' }}>
                    {equipped
                      ? `★ Team · Lv.${activeInst?.level}`
                      : ownedEvo
                        ? `★ LV.50 UPGRADED · Lv.${ownedEvo.level}`
                        : inst
                          ? `Lv.${inst.level} · HP ${inst.currentHp}/${inst.maxHp}`
                          : sp.rarity.toUpperCase()}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Right: Detailed Ritmon Inspector (Lore, Ability, Size, Lv.1–20 Skill Tree, Lv.50 Upgrade Form!) */}
        <aside className="lobby-panel inspector-panel" aria-label="Selected Ritmon details">
          {selectedSpecies && scaledStats ? (
            <>
              <h2 className="panel-heading">
                #{String(selectedSpecies.dex).padStart(2, '0')} {selectedSpecies.name}
                <span className="panel-badge">
                  {inspectUpgraded ? '★ LV.50 APEX' : selectedSpecies.rarity.toUpperCase()}
                </span>
              </h2>

              <div className={`inspector-hero ${inspectUpgraded ? 'inspector-hero--apex' : ''}`}>
                <img
                  src={`/${selectedSpecies.battleSprite.replace(/^public\//, '')}`}
                  alt={selectedSpecies.name}
                  width={inspectUpgraded ? 132 : 112}
                  height={inspectUpgraded ? 132 : 112}
                  className="pixel-art"
                />
                <strong style={{ color: '#fde047', fontSize: '0.84rem' }}>{selectedSpecies.title}</strong>
                <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', justifyContent: 'center' }}>
                  {selectedSpecies.types.map((t) => (
                    <span key={t} className="type-chip">
                      {t}
                    </span>
                  ))}
                  <span className="type-chip">
                    {selectedSpecies.heightCm ?? 80} cm · {selectedSpecies.weightKg ?? 24} kg
                  </span>
                </div>

                {selectedOwned ? (
                  <button
                    type="button"
                    className={`rpg-btn ${selectedEquipped ? '' : 'rpg-btn--gold'}`}
                    onClick={() => onToggleTeam(selectedOwned.instanceId)}
                  >
                    {selectedEquipped ? 'Remove from Active Team' : '+ Equip to Active Team'}
                  </button>
                ) : (
                  <span className="hud-sub">
                    Tall Grass Habitat: {selectedSpecies.habitats.map((h) => h.replace('.tmx', '')).join(', ')}
                  </span>
                )}
              </div>

              {selectedSpecies.description && (
                <p style={{ margin: '0.2rem 0', fontSize: '0.8rem', lineHeight: 1.45, color: '#cbd5e1' }}>
                  {selectedSpecies.description}
                </p>
              )}

              {selectedSpecies.ability && (
                <div className="phase-note" style={{ padding: '0.5rem 0.7rem' }}>
                  <strong style={{ color: '#fde047' }}>Passive Ability — {selectedSpecies.ability.name}:</strong>{' '}
                  {selectedSpecies.ability.desc}
                </div>
              )}

              <h3 className="inspector-subhead" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                <span>7 Power Moves (Choose 4 for Battle)</span>
                {selectedOwned && (
                  <span className="panel-badge" style={{ fontSize: '0.66rem' }}>
                    ACTIVE: {activeMoveIds.length}/4
                  </span>
                )}
              </h3>
              <div className="moves-list">
                {learnset.map((entry) => {
                  const mv = moveMap.get(entry.moveId);
                  if (!mv) return null;
                  const isActive = activeMoveIds.includes(entry.moveId);
                  const isUnlocked = selectedOwned ? selectedOwned.level >= entry.level : entry.level <= inspectLevel;
                  const canToggle = Boolean(selectedOwned && isUnlocked && onToggleMove);
                  return (
                    <div
                      key={`${entry.level}_${entry.moveId}`}
                      className="move-row"
                      style={{
                        opacity: isUnlocked ? 1 : 0.62,
                        borderColor: isActive ? '#4ade80' : undefined,
                      }}
                    >
                      <div className="move-row-top">
                        <strong>
                          {isUnlocked ? '' : '🔒 '}
                          {mv.name}
                        </strong>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                          <span className="type-chip">
                            LV.{entry.level} · {mv.type}
                          </span>
                          {canToggle && (
                            <button
                              type="button"
                              className={`rpg-btn ${isActive ? '' : 'rpg-btn--gold'}`}
                              style={{
                                padding: '0.16rem 0.48rem',
                                fontSize: '0.64rem',
                                borderColor: isActive ? '#4ade80' : undefined,
                                color: isActive ? '#86efac' : undefined,
                              }}
                              onClick={() => onToggleMove?.(selectedOwned!.instanceId, entry.moveId)}
                            >
                              {isActive ? '✔ IN BATTLE' : activeMoveIds.length >= 4 ? '⇄ SWAP IN' : '+ EQUIP'}
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="move-row-meta">
                        <span>{mv.category.toUpperCase()}</span>
                        <span>PWR {mv.power || 'SHIELD/BUFF'}</span>
                        <span>ACC {mv.accuracy}%</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <h3 className="inspector-subhead">
                Combat Stats at Lv.{inspectLevel} {inspectUpgraded ? '(+30% Lv.50 Upgrade)' : ''}
              </h3>
              <div className="stats-bars">
                {(
                  [
                    ['HP', scaledStats.maxHp, 360],
                    ['ATK', scaledStats.atk, 240],
                    ['DEF', scaledStats.def, 240],
                    ['SPA', scaledStats.spa, 240],
                    ['SPD', scaledStats.spd, 240],
                    ['SPE', scaledStats.spe, 240],
                  ] as const
                ).map(([label, val, maxScale]) => (
                  <div key={label} className="stat-row">
                    <span className="stat-label">{label}</span>
                    <div className="stat-track">
                      <div
                        className="stat-fill"
                        style={{ inlineSize: `${Math.min(100, Math.round((val / maxScale) * 100))}%` }}
                      />
                    </div>
                    <span className="stat-val">{val}</span>
                  </div>
                ))}
              </div>

              {/* Dedicated Level 50 Upgrade Form Showcase directly below Combat Stats! */}
              {evoSpecies && evoStatsLv50 ? (
                <div className="lv50-upgrade-card">
                  <div className="lv50-upgrade-head">
                    <strong className="rpg-pixel-font" style={{ color: '#fde047', fontSize: '0.78rem' }}>
                      ★ LV.50 UPGRADE FORM
                    </strong>
                    <button
                      type="button"
                      className="rpg-btn rpg-btn--gold"
                      style={{ padding: '0.2rem 0.55rem', fontSize: '0.68rem' }}
                      onClick={() => setSelectedSpeciesId(evoSpecies.id)}
                    >
                      Inspect Lv.50 ▶
                    </button>
                  </div>

                  <div className="lv50-upgrade-body">
                    <div className="lv50-upgrade-art">
                      <img
                        src={`/${evoSpecies.battleSprite.replace(/^public\//, '')}`}
                        alt={evoSpecies.name}
                        width={92}
                        height={92}
                        className="pixel-art battle-mon-upgraded"
                      />
                    </div>
                    <div className="lv50-upgrade-info">
                      <div style={{ fontWeight: 800, color: '#fef08a', fontSize: '0.94rem' }}>
                        ★ {evoSpecies.name}
                      </div>
                      {evoSpecies.title && (
                        <div style={{ fontSize: '0.72rem', color: '#cbd5e1' }}>{evoSpecies.title}</div>
                      )}
                      <div style={{ display: 'flex', gap: '0.25rem', flexWrap: 'wrap', marginTop: '0.25rem' }}>
                        {evoSpecies.types.map((t) => (
                          <span key={t} className="type-chip">
                            {t}
                          </span>
                        ))}
                        <span className="type-chip" style={{ color: '#fde047' }}>
                          AT LV.50
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="lv50-stats-preview">
                    {(
                      [
                        ['HP', evoStatsLv50.maxHp, scaledStats.maxHp, 420],
                        ['ATK', evoStatsLv50.atk, scaledStats.atk, 300],
                        ['DEF', evoStatsLv50.def, scaledStats.def, 300],
                        ['SPA', evoStatsLv50.spa, scaledStats.spa, 300],
                        ['SPD', evoStatsLv50.spd, scaledStats.spd, 300],
                        ['SPE', evoStatsLv50.spe, scaledStats.spe, 300],
                      ] as const
                    ).map(([label, lv50Val, curVal, maxScale]) => {
                      const diff = lv50Val - curVal;
                      return (
                        <div key={label} className="stat-row">
                          <span className="stat-label">{label}</span>
                          <div className="stat-track">
                            <div
                              className="stat-fill stat-fill--lv50"
                              style={{ inlineSize: `${Math.min(100, Math.round((lv50Val / maxScale) * 100))}%` }}
                            />
                          </div>
                          <span className="stat-val" style={{ inlineSize: 'auto', minInlineSize: '72px', textAlign: 'end' }}>
                            {lv50Val}{' '}
                            {diff > 0 && <span style={{ color: '#4ade80', fontSize: '0.68rem' }}>(+{diff})</span>}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : preEvoBase ? (
                <div className="lv50-upgrade-card">
                  <div className="lv50-upgrade-head">
                    <strong className="rpg-pixel-font" style={{ color: '#fde047', fontSize: '0.76rem' }}>
                      ★ LV.50 APEX EVOLUTION OF #{String(preEvoBase.dex).padStart(2, '0')} {preEvoBase.name.toUpperCase()}
                    </strong>
                    <button
                      type="button"
                      className="rpg-btn"
                      style={{ padding: '0.2rem 0.55rem', fontSize: '0.68rem' }}
                      onClick={() => setSelectedSpeciesId(preEvoBase.id)}
                    >
                      ← Base Form
                    </button>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', fontSize: '0.78rem', color: '#cbd5e1' }}>
                    <img
                      src={`/${preEvoBase.battleSprite.replace(/^public\//, '')}`}
                      alt={preEvoBase.name}
                      width={48}
                      height={48}
                      className="pixel-art"
                    />
                    <span>
                      Evolves from <strong>{preEvoBase.name}</strong> upon reaching <strong>Level 50</strong> with +30% Apex
                      Combat Stats &amp; Golden Battle Aura!
                    </span>
                  </div>
                </div>
              ) : null}
            </>
          ) : (
            <p className="hud-sub">Select a Ritmon to inspect its powers and stats.</p>
          )}
        </aside>
      </main>
    </div>
  );
}
