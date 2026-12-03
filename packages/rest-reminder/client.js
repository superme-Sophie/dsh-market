window.__ModuleLoader__.load({
  id: 'dsh-rest-reminder',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect } = React;

    const EVERY_MS = 20 * 60 * 1000; // remind every 20 minutes
    const VISIBLE_MS = 20 * 1000;   // keep the reminder up for 20 seconds

    function RestBadge({ t, locale }) {
      const [visible, setVisible] = useState(false);
      const [, setRevision] = useState(0);

      useEffect(() => {
        let hideTimer;
        const shower = setInterval(() => {
          setVisible(true);
          hideTimer = setTimeout(() => setVisible(false), VISIBLE_MS);
        }, EVERY_MS);
        const unsubscribe = locale.subscribe(() => setRevision(rev => rev + 1));
        return () => {
          clearInterval(shower);
          if (hideTimer !== undefined) clearTimeout(hideTimer);
          unsubscribe();
        };
      }, []);

      if (!visible) return null;
      return h('button', {
        type: 'button',
        onClick: () => setVisible(false),
        title: t('dismiss'),
        'aria-label': t('dismiss'),
        style: {
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          padding: '2px 10px',
          borderRadius: 999,
          border: '1px solid var(--dsw-alias-state-warn-primary)',
          background: 'var(--dsw-alias-bg-layer-1)',
          color: 'var(--dsw-alias-label-primary)',
          fontSize: 12,
          lineHeight: '18px',
          cursor: 'pointer',
          font: 'inherit',
        },
      },
        h('svg', {
          viewBox: '0 0 36 36',
          width: 14,
          height: 14,
          'aria-hidden': true,
          style: { display: 'block', flexShrink: 0 },
        },
          h('path', {
            d: 'M4 18c4.5-7 9.3-10.5 14-10.5S27.5 11 32 18c-4.5 7-9.3 10.5-14 10.5S8.5 25 4 18Z',
            fill: 'none',
            stroke: 'var(--dsw-alias-state-warn-primary)',
            strokeWidth: 2.6,
            strokeLinejoin: 'round',
          }),
          h('circle', { cx: 18, cy: 18, r: 5.5, fill: 'var(--dsw-alias-state-warn-primary)' }),
        ),
        h('span', null, t('rest')),
      );
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(
          () => ctx.locale.register('dsh-rest-reminder', {
            en: {
              rest: 'Look far away — give your eyes a 20-second break',
              dismiss: 'Dismiss the reminder',
            },
            zh: {
              rest: '看看远处，让眼睛休息 20 秒',
              dismiss: '关闭这条提醒',
            },
          }),
          'rest-reminder: dictionary',
        );
        const t = ctx.locale.bind('dsh-rest-reminder');
        ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
          name: 'conversation.composer.dock', id: 'rest-reminder', order: 6,
        }, () => RestBadge({ t, locale: ctx.locale })));
      },
    };
  },
});
