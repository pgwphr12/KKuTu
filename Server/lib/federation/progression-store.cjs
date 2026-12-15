'use strict';

const { levelFromTotalXp } = require('../index.cjs');

function createFederatedProgressionStore(pool) {
  return {
    async getFederatedProgression(subject) {
      const row = (await pool.query('SELECT total_xp FROM federated_progression WHERE subject=$1', [subject])).rows[0];
      const totalXp = Number(row ? row.total_xp : 0);
      if (!Number.isSafeInteger(totalXp)) throw new Error('Federated XP value exceeds the safe integer range.');
      return { totalXp, ...levelFromTotalXp(totalXp) };
    },
    async applyFederatedXpEvent(event) {
      const db = await pool.connect();
      try {
        await db.query('BEGIN');
        const inserted = await db.query(
          `INSERT INTO federated_xp_events(event_id,subject,game_id,source_server_id,xp_delta,awarded_at)
           VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(event_id) DO NOTHING RETURNING event_id`,
          [event.eventId, event.subject, event.gameId, event.sourceServerId, event.xpDelta, event.awardedAt]
        );
        if (inserted.rowCount) {
          await db.query(
            `INSERT INTO federated_progression(subject,total_xp,updated_at) VALUES($1,$2,$3)
             ON CONFLICT(subject) DO UPDATE SET total_xp=federated_progression.total_xp+EXCLUDED.total_xp,updated_at=EXCLUDED.updated_at`,
            [event.subject, event.xpDelta, Date.now()]
          );
        } else {
          const existing = (await db.query('SELECT subject,game_id,source_server_id,xp_delta FROM federated_xp_events WHERE event_id=$1', [event.eventId])).rows[0];
          if (!existing || existing.subject !== event.subject || existing.game_id !== event.gameId || existing.source_server_id !== event.sourceServerId || Number(existing.xp_delta) !== event.xpDelta) throw Object.assign(new Error('Federated event ID conflicts with an existing award.'), { status: 409 });
        }
        const row = (await db.query('SELECT total_xp FROM federated_progression WHERE subject=$1 FOR UPDATE', [event.subject])).rows[0];
        const totalXp = Number(row ? row.total_xp : 0);
        if (!Number.isSafeInteger(totalXp)) throw new Error('Federated XP value exceeds the safe integer range.');
        await db.query('COMMIT');
        return { totalXp, ...levelFromTotalXp(totalXp) };
      } catch (error) {
        await db.query('ROLLBACK');
        throw error;
      } finally {
        db.release();
      }
    }
  };
}

module.exports = { createFederatedProgressionStore };
