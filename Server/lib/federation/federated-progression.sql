-- Run separately on every participating server. It stores only XP/level data,
-- not Discord IDs, session tokens, ping, inventory, or cosmetic equipment.
CREATE TABLE IF NOT EXISTS federated_xp_events (
  event_id varchar(128) PRIMARY KEY,
  subject char(43) NOT NULL,
  game_id varchar(128) NOT NULL,
  source_server_id varchar(100) NOT NULL,
  xp_delta integer NOT NULL CHECK (xp_delta BETWEEN 0 AND 500),
  awarded_at bigint NOT NULL
);

CREATE TABLE IF NOT EXISTS federated_progression (
  subject char(43) PRIMARY KEY,
  total_xp bigint NOT NULL DEFAULT 0 CHECK (total_xp >= 0),
  updated_at bigint NOT NULL
);
