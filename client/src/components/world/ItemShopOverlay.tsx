import { useMemo, useState } from 'react';
import type { ItemCategory, ItemDef, PlayerSave, RitmonSpecies } from '../../types/game';
import { soundFx } from '../../game/audio/soundFx';

interface ItemShopOverlayProps {
  save: PlayerSave;
  items: ItemDef[];
  ritmons: RitmonSpecies[];
  /** 'bag' = strictly Adventurer Bag (NO buying allowed!). 'shop' = Shopkeeper NPC (can buy items!). */
  mode: 'shop' | 'bag';
  onBuy: (itemId: string) => { ok: boolean; message: string };
  onUseHeal: (itemId: string, instanceId: string) => boolean;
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
  onBuy,
  onUseHeal,
  onClose,
}: ItemShopOverlayProps) {
  const [notice, setNotice] = useState<string>(
    mode === 'bag' ? 'Select an item to use on your active team.' : 'Welcome to the Ritmon Item Shop!'
  );
  const [tab, setTab] = useState<'buy' | 'bag'>(mode === 'bag' ? 'bag' : 'buy');
  const [catFilter, setCatFilter] = useState<'all' | ItemCategory>('all');
  const spMap = useMemo(() => new Map(ritmons.map((r) => [r.id, r])), [ritmons]);

  const activeTeam = save.activeTeamIds
    .map((id) => save.collection.find((c) => c.instanceId === id))
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  const showingShop = mode === 'shop' && tab === 'buy';

  const presentCategories = useMemo(() => {
    const visible = showingShop ? items.filter((i) => !i.shopHidden) : items;
    const s = new Set(visible.map((i) => i.category));
    return CATEGORY_TABS.filter((c) => c.key === 'all' || s.has(c.key));
  }, [items, showingShop]);

  const filteredItems = useMemo(() => {
    const base = showingShop ? items.filter((i) => !i.shopHidden) : items;
    return catFilter === 'all' ? base : base.filter((i) => i.category === catFilter);
  }, [catFilter, items, showingShop]);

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
              <h2 className="dialog-title">{mode === 'bag' ? 'Adventurer Bag' : 'Merchant Kael · Item Shop'}</h2>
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

        {/* Only show Buy/Bag tabs inside an actual Shopkeeper NPC! Bag mode NEVER shows Buy! */}
        {mode === 'shop' && (
          <div className="auth-tabs" style={{ maxInlineSize: '300px' }}>
            <button type="button" className="auth-tab" aria-selected={tab === 'buy'} onClick={() => setTab('buy')}>
              Buy Items
            </button>
            <button type="button" className="auth-tab" aria-selected={tab === 'bag'} onClick={() => setTab('bag')}>
              My Bag
            </button>
          </div>
        )}

        {/* Scalable Item Category Filter Bar (ready for 50+ future items!) */}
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
            {/* Scalable Grid of Owned Items (View Only — No Buy button inside Bag!) */}
            <div className="bag-items-strip" style={{ maxBlockSize: '190px', overflowY: 'auto' }}>
              {filteredItems.map((item) => (
                <div key={item.id} className="bag-item-chip" style={{ borderColor: item.color }}>
                  <img src={item.icon} alt={item.name} width={28} height={28} className="pixel-art" />
                  <div>
                    <div style={{ fontWeight: 800, fontSize: '0.8rem' }}>{item.name}</div>
                    <div className="hud-sub">Owned: x{save.inventory[item.id] ?? 0}</div>
                  </div>
                </div>
              ))}
            </div>

            {activeTeam.length === 0 ? (
              <div className="phase-note">Choose your starter Ritmon in the Research Lab first!</div>
            ) : (
              activeTeam.map((inst) => {
                const sp = spMap.get(inst.speciesId);
                const pct = Math.round((inst.currentHp / Math.max(1, inst.maxHp)) * 100);
                return (
                  <div key={inst.instanceId} className="shop-row">
                    {sp && (
                      <img
                        src={`/${sp.overworldSprite.replace(/^public\//, '')}`}
                        alt={sp.name}
                        width={38}
                        height={38}
                        className="pixel-art"
                      />
                    )}
                    <div className="shop-info">
                      <strong>
                        {sp?.name ?? inst.speciesId} (Lv.{inst.level})
                      </strong>
                      <div className="hp-bar-track">
                        <div className="hp-bar-fill" style={{ inlineSize: `${pct}%` }} />
                      </div>
                      <span className="hud-sub">
                        HP {inst.currentHp} / {inst.maxHp}
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                      {items
                        .filter((it) => it.category === 'heal')
                        .map((it) => {
                          const qty = save.inventory[it.id] ?? 0;
                          return (
                            <button
                              key={it.id}
                              type="button"
                              className="rpg-btn"
                              disabled={qty <= 0 || inst.currentHp >= inst.maxHp}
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
                    </div>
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
