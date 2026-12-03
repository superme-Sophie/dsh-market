window.__ModuleLoader__.load({
  id: 'dsh-composer-clock',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect } = React;

    function ClockBadge() {
      const [now, setNow] = useState(() => new Date());
      useEffect(() => {
        const timer = setInterval(() => setNow(new Date()), 15_000);
        return () => clearInterval(timer);
      }, []);
      const time = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const date = now.toLocaleDateString([], { month: 'short', day: 'numeric', weekday: 'short' });
      return h('div', {
        style: {
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          padding: '2px 10px',
          borderRadius: 999,
          border: '1px solid var(--dsw-alias-border-l1)',
          background: 'var(--dsw-alias-bg-layer-1)',
          color: 'var(--dsw-alias-label-secondary)',
          fontSize: 12,
          lineHeight: '18px',
          userSelect: 'none',
        },
      },
        h('svg', {
          viewBox: '0 0 36 36',
          width: 14,
          height: 14,
          'aria-hidden': true,
          style: { display: 'block', flexShrink: 0 },
        },
          h('circle', { cx: 18, cy: 18, r: 13, fill: 'none', stroke: 'var(--dsw-alias-label-secondary)', strokeWidth: 3 }),
          h('path', {
            d: 'M18 10v8l5.5 3.5',
            fill: 'none',
            stroke: 'var(--dsw-alias-label-primary)',
            strokeWidth: 3,
            strokeLinecap: 'round',
            strokeLinejoin: 'round',
          }),
        ),
        h('span', {
          style: {
            fontWeight: 600,
            color: 'var(--dsw-alias-label-primary)',
            fontVariantNumeric: 'tabular-nums',
          },
        }, time),
        h('span', null, date),
      );
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
          name: 'conversation.composer.dock', id: 'composer-clock', order: 5,
        }, ClockBadge));
      },
    };
  },
});
