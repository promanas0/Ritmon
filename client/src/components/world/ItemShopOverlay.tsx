import { useMemo, useState } from 'react';
import type { ItemCategory, ItemDef, PlayerSave, RitmonSpecies } from '../../types/game';
import { xpNeededForLevel } from '../../game/battle/ritmonMath';
import { soundFx } from '../../game/audio/soundFx';

interface ItemShopOverlayProps {
  save: PlayerSave;
  items: ItemDef[];
  ritmons: RitmonSpecies[];
  /** 'bag' = strictly Adventurer Bag (NO buying allowed!). 'shop' = Shopkeeper NPC (can buy items!). */
  mode: 'shop' | 'bag';
  inCave?: boolean;
  itemsDisabledInArena?: boolean;
  onBuy: (itemId: string) => { ok: boolean; message: string };
  onUseHeal: (itemId: string, instanceId: string) => boolean;
  onUseExpPotion?: (
    itemId: string,
    instanceId: string
  ) => { ok: boolean; leveledUp: boolean; newLevel: number; xpAdded: number };
  onUseEscapeRope?: () => void;
  onReorderTeam?: (orderedIds: string[]) => void;
  onTogglePartnerHidden?: (hidden: boolean) => void;
  onClose: () => void;
}

const CATEGORY_TABS: { key: 'all' | ItemCategory; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'heal', label: '🧪 Heal' },
  { key: 'capture', label: '🟣 Orbs' },
  { key: 'boost', label: '⚡ Boost' },
  { key: 'revive', label: '💖 Revive' },
  { key: 'stone', label: '💎 Stones' },
  { key: 'special', label: '✨ Special' },
];

export function ItemShopOverlay({
  save,
  items,
  ritmons,
  mode,
  inCave = false,
  itemsDisabledInArena = false,
  onBuy,
  onUseHeal,
  onUseExpPotion,
  onUseEscapeRope,
  onReorderTeam,
  onTogglePartnerHidden,
  onClose,
}: ItemShopOverlayProps) {
  const [notice, setNotice] = useState<string>(
    mode === 'bag'
      ? 'Drag or tap ▲ / ▼ to set which Ritmon fights #1 FIRST!'
      : 'Welcome to the Ritmon Item Shop!'
  );
  const [tab, setTab] = useState<'buy' | 'bag'>(mode === 'bag' ? 'bag' : 'buy');
  const [bagSection, setBagSection] = useState<'ritmons' | 'items'>('ritmons');
  const [catFilter, setCatFilter] = useState<'all' | ItemCategory>('all');
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const spMap = useMemo(() => new Map(ritmons.map((r) => [r.id, r])), [ritmons]);

  const activeTeam = save.activeTeamIds
    .map((id) => save.collection.find((c) => c.instanceId === id))
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  const showingShop = mode === 'shop' && tab === 'buy';

  const isShopVisible = (i: ItemDef) => {
    if (i.shopHidden) return false;
    if (i.unlockByQuest === 'ropeQuest' && save.ropeQuest !== 'completed') return false;
    return true;
  };

  const presentCategories = useMemo(() => {
    const visible = showingShop ? items.filter(isShopVisible) : items;
    const s = new Set(visible.map((i) => i.category));
    return CATEGORY_TABS.filter((c) => c.key === 'all' || s.has(c.key));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, showingShop, save.ropeQuest]);

  const filteredItems = useMemo(() => {
    const base = showingShop ? items.filter(isShopVisible) : items;
    return catFilter === 'all' ? base : base.filter((i) => i.category === catFilter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catFilter, items, showingShop, save.ropeQuest]);

  const moveTeamSlot = (fromIdx: number, toIdx: number) => {
    if (!onReorderTeam || fromIdx === toIdx || toIdx < 0 || toIdx >= save.activeTeamIds.length) return;
    const next = [...save.activeTeamIds];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    soundFx.playUiConfirm();
    onReorderTeam(next);
    const leadInst = save.collection.find((c) => c.instanceId === next[0]);
    const leadSp = leadInst ? spMap.get(leadInst.speciesId) : undefined;
    if (leadSp) setNotice(`${leadSp.name} is now #1 LEAD and will enter battle first!`);
  };

  return (
    <div
      className="overlay-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'bag' ? 'Adventurer Bag' : 'Ritmon Item Shop'}
    >
      <section className="overlay-card overlay-card--wide">
        <div className="overlay-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
            <img src="/sprites/icons/bag.png" alt="" width={40} height={40} className="pixel-art" />
            <div>
              <h2 className="dialog-title">{mode === 'bag' ? 'Adventurer Bag & Battle Order' : 'Merchant Kael · Item Shop'}</h2>
              <p className="hud-sub" style={{ margin: '0.2rem 0 0' }}>
                {notice}
              </p>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <span className="stumble-currency-pill">
              <img src="/sprites/icons/coin.png" alt="" width={20} height={20} className="pixel-art" />
              <span>{save.coins}</span>
            </span>
            <button type="button" className="rpg-btn" onClick={onClose}>
              Close
            </button>
          </div>
        </div>

        {/* Only show Buy/Bag tabs inside an actual Shopkeeper NPC! Bag mode shows 2 clean sections: Items & Ritmons! */}
        {mode === 'shop' ? (
          <div className="auth-tabs" style={{ maxInlineSize: '300px' }}>
            <button type="button" className="auth-tab" aria-selected={tab === 'buy'} onClick={() => setTab('buy')}>
              Buy Items
            </button>
            <button type="button" className="auth-tab" aria-selected={tab === 'bag'} onClick={() => setTab('bag')}>
              My Bag
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div className="auth-tabs" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', maxInlineSize: '320px', flex: '1 1 220px' }}>
              <button
                type="button"
                className="auth-tab"
                aria-selected={bagSection === 'ritmons'}
                onClick={() => setBagSection('ritmons')}
              >
                🐾 Ritmons ({activeTeam.length})
              </button>
              <button
                type="button"
                className="auth-tab"
                aria-selected={bagSection === 'items'}
                onClick={() => setBagSection('items')}
              >
                🎒 Items
              </button>
            </div>
            {onTogglePartnerHidden && activeTeam.length > 0 && (
              <button
                type="button"
                className="rpg-btn"
                style={{
                  padding: '0.32rem 0.65rem',
                  fontSize: '0.72rem',
                  borderColor: save.partnerHidden ? '#64748b' : '#4ade80',
                  color: save.partnerHidden ? '#cbd5e1' : '#86efac',
                  background: save.partnerHidden ? 'rgba(30,41,59,0.85)' : 'rgba(20,83,45,0.65)',
                }}
                onClick={() => {
                  const nextHidden = !save.partnerHidden;
                  soundFx.playUiConfirm();
                  onTogglePartnerHidden(nextHidden);
                  setNotice(
                    nextHidden
                      ? 'Partner Ritmon hidden! Tap again anytime to call it back out.'
                      : 'Partner Ritmon is now walking outside behind you!'
                  );
                }}
                title="Show or hide your lead Ritmon walking behind you in the world"
              >
                {save.partnerHidden ? '🙈 Show Partner' : '🐾 Hide Partner'}
              </button>
            )}
          </div>
        )}

        {(showingShop || bagSection === 'items') && (
          <div className="item-cat-pills">
            {presentCategories.map((c) => (
              <button
                key={c.key}
                type="button"
                className={`item-cat-pill ${catFilter === c.key ? 'is-active' : ''}`}
                onClick={() => setCatFilter(c.key)}
              >
                {c.label}
              </button>
            ))}
          </div>
        )}

        {showingShop ? (
          <div className="shop-list" style={{ maxBlockSize: '420px', overflowY: 'auto' }}>
            {filteredItems.map((item) => {
              const owned = save.inventory[item.id] ?? 0;
              const canAfford = save.coins >= item.price;
              return (
                <div key={item.id} className="shop-row">
                  <div className="shop-icon" style={{ borderColor: item.color }}>
                    <img src={item.icon} alt={item.name} width={36} height={36} className="pixel-art" />
                  </div>
                  <div className="shop-info">
                    <strong>
                      {item.name} {item.healAmount ? `(+${item.healAmount} HP)` : ''}
                      {item.rarity && (
                        <span className="type-chip" style={{ marginInlineStart: '0.4rem' }}>
                          {item.rarity.toUpperCase()}
                        </span>
                      )}
                    </strong>
                    <small>{item.description}</small>
                    <span className="hud-sub">In Bag: x{owned}</span>
                  </div>
                  <button
                    type="button"
                    className="rpg-btn rpg-btn--gold"
                    disabled={!canAfford}
                    onClick={() => {
                      const res = onBuy(item.id);
                      if (res.ok) soundFx.playUiConfirm();
                      setNotice(res.message);
                    }}
                  >
                    <img src="/sprites/icons/coin.png" alt="" width={18} height={18} className="pixel-art" />
                    Buy {item.price}
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="shop-list">
            {/* In Shop -> My Bag tab show mini switcher too */}
            {mode === 'shop' && (
              <div className="auth-tabs" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', maxInlineSize: '300px' }}>
                <button type="button" className="auth-tab" aria-selected={bagSection === 'items'} onClick={() => setBagSection('items')}>
                  🎒 Items
                </button>
                <button type="button" className="auth-tab" aria-selected={bagSection === 'ritmons'} onClick={() => setBagSection('ritmons')}>
                  🐾 Ritmons ({activeTeam.length})
                </button>
              </div>
            )}

            {bagSection === 'items' ? (
              /* SECTION 1: CLEAN OWNED ITEMS GRID */
              <div className="bag-items-strip" style={{ maxBlockSize: '360px', overflowY: 'auto' }}>
                {itemsDisabledInArena && (
                  <div className="auth-error" style={{ gridColumn: '1 / -1', marginBottom: '0.35rem' }}>
                    🚫 Items are disabled by the Room Host for this Battle Arena match!
                  </div>
                )}
                {filteredItems.map((item) => {
                  const qty = save.inventory[item.id] ?? 0;
                  const canUseRope = item.id === 'escape_rope' && qty > 0 && inCave && onUseEscapeRope;
                  return (
                    <div key={item.id} className="bag-item-chip" style={{ borderColor: item.color }}>
                      <img src={item.icon} alt={item.name} width={30} height={30} className="pixel-art" />
                      <div style={{ flex: 1, minInlineSize: 0 }}>
                        <div style={{ fontWeight: 800, fontSize: '0.82rem' }}>{item.name}</div>
                        <div className="hud-sub">Owned: x{qty}</div>
                      </div>
                      {canUseRope && (
                        <button
                          type="button"
                          className="rpg-btn rpg-btn--gold"
                          style={{ padding: '0.25rem 0.55rem', fontSize: '0.7rem' }}
                          onClick={() => {
                            soundFx.playSummon();
                            onUseEscapeRope();
                          }}
                        >
                          🪢 Exit Cave
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : activeTeam.length === 0 ? (
              <div className="phase-note">Choose your starter Ritmon in the Research Lab first!</div>
            ) : (
              /* SECTION 2: REORDERABLE ACTIVE RITMONS (Heal Potion buttons appear ONLY when HP < MaxHP!) */
              activeTeam.map((inst, idx) => {
                const sp = spMap.get(inst.speciesId);
                const hpPct = Math.round((inst.currentHp / Math.max(1, inst.maxHp)) * 100);
                const needsHeal = inst.currentHp < inst.maxHp || inst.status === 'poison';
                const xpNeed = xpNeededForLevel(inst.level);
                const xpPct = Math.min(100, Math.round((inst.xp / Math.max(1, xpNeed)) * 100));
                const isDragging = dragIdx === idx;
                const isOver = dragOverIdx === idx && dragIdx !== null && dragIdx !== idx;
                const availHeals =
                  needsHeal && !itemsDisabledInArena
                    ? items.filter((it) => it.category === 'heal' && (save.inventory[it.id] ?? 0) > 0)
                    : [];
                const availExpPotions =
                  onUseExpPotion && !itemsDisabledInArena
                    ? items.filter((it) => Boolean(it.xpAmount) && (save.inventory[it.id] ?? 0) > 0)
                    : [];

                return (
                  <div
                    key={inst.instanceId}
                    draggable={Boolean(onReorderTeam && activeTeam.length > 1)}
                    onDragStart={() => setDragIdx(idx)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOverIdx(idx);
                    }}
                    onDragLeave={() => setDragOverIdx((cur) => (cur === idx ? null : cur))}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (dragIdx !== null) moveTeamSlot(dragIdx, idx);
                      setDragIdx(null);
                      setDragOverIdx(null);
                    }}
                    onDragEnd={() => {
                      setDragIdx(null);
                      setDragOverIdx(null);
                    }}
                    className={`shop-row bag-team-row ${idx === 0 ? 'bag-team-row--lead' : ''} ${
                      isDragging ? 'is-dragging' : ''
                    } ${isOver ? 'is-drop-target' : ''}`}
                  >
                    {onReorderTeam && activeTeam.length > 1 && (
                      <div className="reorder-controls" title="Drag or tap arrows to change battle order">
                        <button
                          type="button"
                          className="reorder-arrow-btn"
                          disabled={idx === 0}
                          aria-label="Move up"
                          onClick={() => moveTeamSlot(idx, idx - 1)}
                        >
                          ▲
                        </button>
                        <span className="drag-grip">☰</span>
                        <button
                          type="button"
                          className="reorder-arrow-btn"
                          disabled={idx === activeTeam.length - 1}
                          aria-label="Move down"
                          onClick={() => moveTeamSlot(idx, idx + 1)}
                        >
                          ▼
                        </button>
                      </div>
                    )}

                    {sp && (
                      <img
                        src={`/${sp.overworldSprite.replace(/^public\//, '')}`}
                        alt={sp.name}
                        width={40}
                        height={40}
                        className="pixel-art"
                      />
                    )}

                    <div className="shop-info">
                      <strong style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                        <span className={`order-pill ${idx === 0 ? 'order-pill--lead' : ''}`}>
                          {idx === 0 ? '#1 LEAD' : `#${idx + 1}`}
                        </span>
                        <span>{sp?.name ?? inst.speciesId}</span>
                        <span className="level-badge">LV.{inst.level}</span>
                        {inst.status === 'poison' && (
                          <span
                            style={{
                              fontSize: '0.66rem',
                              fontWeight: 900,
                              padding: '0.1rem 0.4rem',
                              borderRadius: 6,
                              background: '#3f6212',
                              color: '#d9f99d',
                              border: '1px solid #a3e635',
                            }}
                          >
                            ☠️ POISONED
                          </span>
                        )}
                        {idx > 0 && onReorderTeam && (
                          <button type="button" className="dm-quick-btn" onClick={() => moveTeamSlot(idx, 0)}>
                            ⬆ Make #1 Lead
                          </button>
                        )}
                      </strong>

                      <div className="hp-bar-track">
                        <div
                          className="hp-bar-fill"
                          style={{
                            inlineSize: `${hpPct}%`,
                            background: hpPct < 25 ? '#f43f5e' : hpPct < 55 ? '#f59e0b' : '#22c55e',
                          }}
                        />
                      </div>
                      <div className="hud-sub" style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
                        <span>
                          HP {inst.currentHp}/{inst.maxHp}
                        </span>
                        <span style={{ color: '#7dd3fc' }}>
                          EXP {inst.xp}/{xpNeed}
                        </span>
                      </div>

                      <div className="exp-bar-track">
                        <div className="exp-bar-fill" style={{ inlineSize: `${xpPct}%` }} />
                      </div>
                    </div>

                    {(availHeals.length > 0 || availExpPotions.length > 0) && (
                      <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                        {availHeals.map((it) => {
                          const qty = save.inventory[it.id] ?? 0;
                          return (
                            <button
                              key={it.id}
                              type="button"
                              className="rpg-btn"
                              onClick={() => {
                                if (onUseHeal(it.id, inst.instanceId)) {
                                  soundFx.playHeal();
                                  setNotice(`Used ${it.name} (+${it.healAmount} HP) on ${sp?.name}!`);
                                }
                              }}
                            >
                              <img src={it.icon} alt="" width={20} height={20} className="pixel-art" />+{it.healAmount}{' '}
                              ({qty})
                            </button>
                          );
                        })}
                        {availExpPotions.map((it) => {
                          const qty = save.inventory[it.id] ?? 0;
                          return (
                            <button
                              key={it.id}
                              type="button"
                              className="rpg-btn rpg-btn--gold"
                              onClick={() => {
                                const r = onUseExpPotion!(it.id, inst.instanceId);
                                if (r.ok) {
                                  soundFx.playQuestComplete();
                                  setNotice(
                                    r.leveledUp
                                      ? `⭐ Used ${it.name}! ${sp?.name} gained +${r.xpAdded} EXP and leveled up to LV.${r.newLevel}!`
                                      : `⭐ Used ${it.name}! ${sp?.name} gained +${r.xpAdded} EXP!`
                                  );
                                }
                              }}
                            >
                              <img src={it.icon} alt="" width={20} height={20} className="pixel-art" />+{it.xpAmount}{' '}
                              EXP ({qty})
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}
      </section>
    </div>
  );
}
