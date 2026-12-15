-- Public candidate: schema only; NO operating or dictionary data.
-- Schema only; no data, passwords, owners, or production sequence values.
BEGIN;
CREATE TABLE kkutu_cw_ko (
    _id integer NOT NULL,
    map text,
    data text
);

CREATE TABLE kkutu_en (
    _id character varying(256) NOT NULL,
    type text,
    mean text NOT NULL,
    hit integer DEFAULT 0 NOT NULL,
    theme text,
    flag integer
);

CREATE TABLE kkutu_injeong (
    _id character varying(256) NOT NULL,
    theme text,
    "createdAt" bigint,
    writer text
);

CREATE TABLE kkutu_ko (
    _id character varying(256) NOT NULL,
    type text,
    mean text NOT NULL,
    hit integer DEFAULT 0 NOT NULL,
    flag integer,
    theme text
);

CREATE TABLE kkutu_manner_en (
    _id character varying(256) NOT NULL,
    "ESH_" boolean,
    "EKT_" boolean,
    "ESH_X" boolean,
    "EKT_X" boolean,
    "KAP_X" boolean,
    "KSH_X" boolean,
    "CSQ_" boolean,
    "KKT_X" boolean,
    "KSH_" boolean
);

CREATE TABLE kkutu_manner_ko (
    _id character varying(256) NOT NULL,
    "KSH_" boolean,
    "KSH_XL" boolean,
    "KSH_L" boolean,
    "KKT_" boolean,
    "KKT_X" boolean,
    "KSH_X" boolean,
    "KKT_L" boolean,
    "KKT_XL" boolean,
    "KAP_" boolean,
    "KAP_X" boolean,
    "KSH_XLS" boolean,
    "KSH_S" boolean,
    "KAP_XL" boolean,
    "KSH_LS" boolean,
    "KKT_S" boolean,
    "KAP_XLS" boolean,
    "KKT_XLS" boolean,
    "KSH_XS" boolean,
    "KAP_LS" boolean,
    "KAP_L" boolean,
    "KAP_S" boolean,
    "KKT_XS" boolean,
    "KAP_XS" boolean,
    "ESH_X" boolean,
    "KDA_" boolean,
    "CSQ_" boolean,
    "KCW_" boolean,
    "KSS_" boolean,
    "KTY_" boolean,
    "HUN_X" boolean,
    "ESS_" boolean,
    "ETY_" boolean,
    "ESH_" boolean,
    "EKT_" boolean,
    "KKT_LS" boolean
);

CREATE TABLE kkutu_shop (
    _id character varying(64) NOT NULL,
    cost bigint,
    hit integer DEFAULT 0 NOT NULL,
    term integer DEFAULT 0 NOT NULL,
    "group" text,
    "updatedAt" bigint,
    options json
);

CREATE TABLE kkutu_shop_desc (
    _id character varying(64) NOT NULL,
    "name_ko_KR" text,
    "desc_ko_KR" text,
    "name_en_US" text,
    "desc_en_US" text
);

CREATE TABLE session (
    profile json,
    _id character varying(64) NOT NULL,
    "createdAt" bigint
);

CREATE TABLE users (
    _id character varying(64) NOT NULL,
    money bigint DEFAULT 0 NOT NULL,
    kkutu json,
    "lastLogin" bigint,
    box json,
    equip json,
    nickname text,
    nickChanged text,
    exordial text,
    black text,
    blockedUntil text,
    server character varying(16),
    password text,
    friends json
);

CREATE TABLE ip_block (
    _id character varying(64) NOT NULL,
    reasonBlocked text,
    ipBlockedUntil text
);

CREATE SEQUENCE kkutu_cw_ko__id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE kkutu_cw_ko__id_seq OWNED BY kkutu_cw_ko._id;

ALTER TABLE ONLY kkutu_cw_ko ALTER COLUMN _id SET DEFAULT nextval('kkutu_cw_ko__id_seq'::regclass);

ALTER TABLE ONLY kkutu_cw_ko
    ADD CONSTRAINT kkutu_cw_ko_key PRIMARY KEY (_id);

ALTER TABLE ONLY kkutu_en
    ADD CONSTRAINT kkutu_en_key PRIMARY KEY (_id);

ALTER TABLE ONLY kkutu_injeong
    ADD CONSTRAINT kkutu_injeong_key PRIMARY KEY (_id);

ALTER TABLE ONLY kkutu_ko
    ADD CONSTRAINT kkutu_kr_key PRIMARY KEY (_id);

ALTER TABLE ONLY kkutu_shop_desc
    ADD CONSTRAINT kkutu_shop_desc_key PRIMARY KEY (_id);

ALTER TABLE ONLY kkutu_shop
    ADD CONSTRAINT kkutu_shop_key PRIMARY KEY (_id);

ALTER TABLE ONLY kkutu_manner_en
    ADD CONSTRAINT kkuut_manner_en_key PRIMARY KEY (_id);

ALTER TABLE ONLY kkutu_manner_ko
    ADD CONSTRAINT kkuut_manner_ko_key PRIMARY KEY (_id);

ALTER TABLE ONLY session
    ADD CONSTRAINT session_key PRIMARY KEY (_id);

ALTER TABLE ONLY users
    ADD CONSTRAINT users_key PRIMARY KEY (_id);
COMMIT;
