import { useMemo, useState } from 'react';
import type { MoveDef, PlayerSave, RitmonSpecies } from '../../types/game';
import { calcStatsForLevel, getSpeciesLearnset, resolveActiveMoveIds, xpNeededForLevel } from '../../game/battle/ritmonMath';

interface RitmonsPageProps {
  save: PlayerSave;
  ritmons: RitmonSpecies[];
  moves: MoveDef[];
  onToggleTeam: (instanceId: string) => void;
  onBack: () => void;
}

export function RitmonsPage({ save, ritmons, moves, onToggleTeam, onBack }: RitmonsPageProps) {
  const [tab, setTab] = useState<'owned' | 'dex'>('owned');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [selectedSpeciesId, setSelectedSpeciesId] = useState<string>(save.collection[0]?.speciesId ?? 'lilbloom');

  const speciesMap = useMemo(() => new Map(ritmons.map((r) => [r.id, r])), [ritmons]);
  const moveMap = useMemo(() => new Map(moves.map((m) => [m.id, m])), [moves]);
  const ownedBySpecies = useMemo(() => new Map(save.collection.map((c) => [c.speciesId, c])), [save.collection]);

  const allTypes = useMemo(() => {
    const s = new Set<string>();
    for (const r of ritmons) for (const t of r.types) s.add(t);
    return ['ALL', ...Array.from(s).sort()];
  }, [ritmons]);

  const visibleDex = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ritmons.filter((r) => {
      if (typeFilter !== 'ALL' && !r.types.includes(typeFilter)) return false;
      if (q && !r.name.toLowerCase().includes(q) && !r.types.some((t) => t.toLowerCase().includes(q))) return false;
      return true;
    });
  }, [ritmons, search, typeFilter]);

  const selectedSpecies = speciesMap.get(selectedSpeciesId) ?? ritmons[0];
  const selectedOwned = selectedSpecies ? ownedBySpecies.get(selectedSpecies.id) : undefined;
  const selectedEquipped = selectedOwned ? save.activeTeamIds.includes(selectedOwned.instanceId) : false;

  const inspectLevel = selectedOwned?.level ?? (selectedSpecies?.stage === 'evolved' ? 50 : 5);
  const inspectUpgraded = Boolean(selectedOwned?.isUpgraded || inspectLevel >= 50);
  const scaledStats = selectedSpecies ? calcStatsForLevel(selectedSpecies, inspectLevel, inspectUpgraded) : null;
  const learnset = selectedSpecies ? getSpeciesLearnset(selectedSpecies) : [];
  const activeMoveIds = selectedOwned && selectedSpecies ? resolveActiveMoveIds(selectedOwned, selectedSpecies) : [];
  const evoSpecies = selectedSpecies?.evolvesTo ? speciesMap.get(selectedSpecies.evolvesTo) : undefined;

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
                Full Dex ({ritmons.length})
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
              ? save.collection.map((inst) => ({ inst, sp: speciesMap.get(inst.speciesId) })).filter((x) => x.sp)
              : visibleDex.map((sp) => ({ inst: ownedBySpecies.get(sp.id), sp }))
            ).map(({ inst, sp }) => {
              if (!sp) return null;
              const isSelected = selectedSpecies?.id === sp.id;
              const equipped = inst ? save.activeTeamIds.includes(inst.instanceId) : false;
              return (
                <button
                  key={inst ? inst.instanceId : sp.id}
                  type="button"
                  className={`ritmon-card ${equipped ? 'ritmon-card--equipped' : ''} ${isSelected ? 'ritmon-card--focused' : ''}`}
                  onClick={() => setSelectedSpeciesId(sp.id)}
                >
                  <img
                    src={`/${sp.battleSprite.replace(/^public\//, '')}`}
                    alt={sp.name}
                    width={64}
                    height={64}
                    className="pixel-art"
                  />
                  <strong>
                    #{String(sp.dex).padStart(2, '0')} {sp.name}
                  </strong>
                  <div style={{ display: 'flex', gap: '0.25rem', flexWrap: 'wrap', justifyContent: 'center' }}>
                    {sp.types.map((t) => (
                      <span key={t} className="type-chip">
                        {t}
                      </span>
                    ))}
                  </div>
                  <span style={{ fontSize: '0.7rem', color: equipped ? '#86efac' : 'var(--text-muted)' }}>
                    {equipped
                      ? `★ Team · Lv.${inst?.level}`
                      : inst
                        ? `Lv.${inst.level} · HP ${inst.currentHp}/${inst.maxHp}`
                        : sp.stage === 'evolved'
                          ? '★ LV.50 UPGRADE'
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

              <h3 className="inspector-subhead">
                Skill Unlocks (Lv.1 / Lv.5 / Lv.10 / Lv.15 / Lv.20)
              </h3>
              <div className="moves-list">
                {learnset.map((entry) => {
                  const mv = moveMap.get(entry.moveId);
                  if (!mv) return null;
                  const isActive = activeMoveIds.includes(entry.moveId);
                  const isUnlocked = selectedOwned ? selectedOwned.level >= entry.level : entry.level <= inspectLevel;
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
                        <span className="type-chip">
                          {isActive ? 'EQUIPPED' : `LV.${entry.level}`} · {mv.type}
                        </span>
                      </div>
                      <div className="move-row-meta">
                        <span>{mv.category.toUpperCase()}</span>
                        <span>PWR {mv.power || 'BUFF'}</span>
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

              {/* Level 50 Upgrade Preview */}
              <div className="phase-note" style={{ padding: '0.6rem 0.75rem', display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                {evoSpecies && (
                  <img
                    src={`/${evoSpecies.battleSprite.replace(/^public\//, '')}`}
                    alt={evoSpecies.name}
                    width={48}
                    height={48}
                    className="pixel-art"
                  />
                )}
                <div style={{ fontSize: '0.78rem' }}>
                  <strong style={{ color: '#fde047' }}>★ Level 50 Upgrade Form:</strong>{' '}
                  {evoSpecies ? (
                    <>
                      Upgrades into <strong>{evoSpecies.name}</strong> (Bigger form + massive HP &amp; Power boost!)
                    </>
                  ) : (
                    <>
                      Awakens <strong>{selectedSpecies.upgradeName || `Apex ${selectedSpecies.name}`}</strong> (+30%
                      Stats + Larger Apex Aura in battle!)
                    </>
                  )}
                </div>
              </div>
            </>
          ) : (
            <p className="hud-sub">Select a Ritmon to inspect its powers and stats.</p>
          )}
        </aside>
      </main>
    </div>
  );
}
