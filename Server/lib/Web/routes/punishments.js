'use strict';
const Store = require('../../sub/p114-private');
const time = new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
});
exports.run = function(app) {
    app.get('/punishments', (req, res, next) => {
        try {
            const list = Store.listPunishments();
            const pages = Math.max(1, Math.ceil(list.length / 30));
            const page = Math.max(1, Math.min(pages, parseInt(req.query.page, 10) || 1));
            const items = list.slice((page - 1) * 30, page * 30).map(entry => ({
                name: entry.name, operator: entry.operator, type: entry.type, status: entry.status,
                reason: entry.reason || "사유 없음",
                start: time.format(entry.at),
                end: entry.action === 'release' ? '—' : entry.endedAt ? time.format(entry.endedAt) :
                    entry.until ? time.format(entry.until) : '기한 없음'
            }));
            res.set('Cache-Control', 'no-store').render('punishments', {items, page, pages});
        } catch (err) {
            next(err);
        }
    });
};
