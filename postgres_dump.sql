--
-- PostgreSQL database dump
--

\restrict hJqZa4Pjiqld0QyH9Ah2trKBtekpk1pIlOBim75HUVgz0QeVCRYFgES6TUzY6yY

-- Dumped from database version 16.11 (f45eb12)
-- Dumped by pg_dump version 16.10

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: admin_users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.admin_users (
    id character varying DEFAULT gen_random_uuid() NOT NULL,
    email character varying NOT NULL,
    display_name character varying NOT NULL,
    password_hash character varying NOT NULL,
    role character varying DEFAULT 'admin'::character varying,
    is_active boolean DEFAULT true,
    last_login_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT now(),
    updated_at timestamp without time zone DEFAULT now()
);


--
-- Name: auth_users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.auth_users (
    id character varying DEFAULT gen_random_uuid() NOT NULL,
    email character varying,
    first_name character varying,
    last_name character varying,
    profile_image_url character varying,
    created_at timestamp without time zone DEFAULT now(),
    updated_at timestamp without time zone DEFAULT now()
);


--
-- Name: sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sessions (
    sid character varying NOT NULL,
    sess jsonb NOT NULL,
    expire timestamp without time zone NOT NULL
);


--
-- Name: users_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.users_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Data for Name: admin_users; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.admin_users (id, email, display_name, password_hash, role, is_active, last_login_at, created_at, updated_at) FROM stdin;
4de53a0d-f805-4a27-85ca-9bfa51327fbc	anja.slivnik@tom-tailor.si	Anja Slivnik	$2b$10$ZjVVj6vvUWsH5oMjnc9IdeJhP00sELL/xRuLCxZ5UGHqBEbehaqby	admin	t	2026-01-12 07:24:04.95	2026-01-05 07:22:49.492061	2026-01-05 07:22:49.492061
c582eb77-c272-40af-b770-8baed87e8bbe	bruno@cdp.local	Bruno	$2b$10$XJzL5t.Kxk/JxlKj/hKxM.Y0cM9EWz.VpNqKNOz0O6wJqDlQMhKLW	admin	t	\N	2025-12-20 09:51:27.368298	2025-12-20 09:51:27.368298
6479ecda-250d-4b6d-82d9-69a654731513	admin@tom-tailor.si	Lara i Anja	$2b$10$cM4/4hmeycmjrTQHAaQLJuW9ciklcvgLxhVDJov5ZURD3Am0MYSvm	superadmin	t	2025-12-30 11:35:18.361	2025-12-20 09:57:21.371925	2025-12-20 09:57:21.371925
43cb51fc-defb-4d5f-8f55-93d6f8683da0	amar@innovate.si	Amar Omerovic	$2b$10$B6UKJRkIu63Z//9GBiTdRu.lqZ24jHVCddUnYc6eKMI2YmOfIZklG	admin	t	2026-01-06 11:40:05.613	2025-12-30 08:40:17.063436	2025-12-30 08:40:17.063436
71a9e0c1-3727-4bc4-bda0-0f42b34dd858	admin@cdp.local	Admin	$2b$10$.0i1V2lYksQHCbJtuDVal.OnOF/qgqGQ1JLhycAguynWaTq/XpKG.	superadmin	t	2026-01-08 19:47:02.462	2025-12-20 09:49:00.730868	2025-12-20 09:49:00.730868
\.


--
-- Data for Name: auth_users; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.auth_users (id, email, first_name, last_name, profile_image_url, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: sessions; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.sessions (sid, sess, expire) FROM stdin;
_ljUij00gv49WjrHXsbqDX1UBXSWQkl5	{"cookie": {"path": "/", "secure": true, "expires": "2026-01-13T06:19:46.164Z", "httpOnly": true, "originalMaxAge": 604800000}, "userId": "71a9e0c1-3727-4bc4-bda0-0f42b34dd858", "userRole": "superadmin", "userEmail": "admin@cdp.local"}	2026-01-15 15:35:33
2CXZGJSEGzZMxwIFBN7VC1TqmxKSEVru	{"cookie": {"path": "/", "secure": true, "expires": "2026-01-05T11:56:07.324Z", "httpOnly": true, "originalMaxAge": 604800000}, "userId": "71a9e0c1-3727-4bc4-bda0-0f42b34dd858", "userRole": "superadmin", "userEmail": "admin@cdp.local"}	2026-01-12 10:35:57
l5CE4puHuenoZql3pGp7bfp7u_u5NzF0	{"cookie": {"path": "/", "secure": false, "expires": "2026-01-15T19:47:02.535Z", "httpOnly": true, "originalMaxAge": 604800000}, "userId": "71a9e0c1-3727-4bc4-bda0-0f42b34dd858", "userRole": "superadmin", "userEmail": "admin@cdp.local"}	2026-01-19 06:32:44
CuRo6YJRdWkCvVRf9JEhEOVBWuDuNoFi	{"cookie": {"path": "/", "secure": true, "expires": "2026-01-12T14:37:20.097Z", "httpOnly": true, "originalMaxAge": 604800000}, "userId": "71a9e0c1-3727-4bc4-bda0-0f42b34dd858", "userRole": "superadmin", "userEmail": "admin@cdp.local"}	2026-01-16 17:56:17
nykKeUn874IWmoD2nLxVptEwE5WX5lrW	{"cookie": {"path": "/", "secure": false, "expires": "2026-01-14T20:03:26.455Z", "httpOnly": true, "originalMaxAge": 604800000}, "userId": "71a9e0c1-3727-4bc4-bda0-0f42b34dd858", "userRole": "superadmin", "userEmail": "admin@cdp.local"}	2026-01-14 20:22:03
FsT_rpacne_G7NjXa0_Grx63LCyGvNin	{"cookie": {"path": "/", "secure": true, "expires": "2026-01-19T07:24:05.018Z", "httpOnly": true, "originalMaxAge": 604800000}, "userId": "4de53a0d-f805-4a27-85ca-9bfa51327fbc", "userRole": "admin", "userEmail": "anja.slivnik@tom-tailor.si"}	2026-01-19 07:36:32
w5UOA2XT_RqpS2L-LqEaTyxXN_kjzfSc	{"cookie": {"path": "/", "secure": true, "expires": "2026-01-06T08:34:16.724Z", "httpOnly": true, "originalMaxAge": 604800000}, "userId": "71a9e0c1-3727-4bc4-bda0-0f42b34dd858", "userRole": "superadmin", "userEmail": "admin@cdp.local"}	2026-01-13 08:03:20
-cHjzxcmO--SauJ0iJIVJCvoSP_zX7dX	{"cookie": {"path": "/", "secure": true, "expires": "2026-01-16T08:19:28.652Z", "httpOnly": true, "originalMaxAge": 604800000}, "userId": "4de53a0d-f805-4a27-85ca-9bfa51327fbc", "userRole": "admin", "userEmail": "anja.slivnik@tom-tailor.si"}	2026-01-16 08:26:09
dSbjMRTj167UP4HcdFMRAZeraKrAJh_v	{"cookie": {"path": "/", "secure": true, "expires": "2026-01-13T11:40:05.677Z", "httpOnly": true, "originalMaxAge": 604800000}, "userId": "43cb51fc-defb-4d5f-8f55-93d6f8683da0", "userRole": "admin", "userEmail": "amar@innovate.si"}	2026-01-19 07:41:56
qo9om-_DMiSntsjDTPOIS_noYAVTxaKh	{"cookie": {"path": "/", "secure": true, "expires": "2026-01-15T09:52:08.505Z", "httpOnly": true, "originalMaxAge": 604800000}, "userId": "4de53a0d-f805-4a27-85ca-9bfa51327fbc", "userRole": "admin", "userEmail": "anja.slivnik@tom-tailor.si"}	2026-01-15 11:56:54
c0Wyko2wR6n79qg4XM0wPP5a0X7VLIBm	{"cookie": {"path": "/", "secure": true, "expires": "2026-01-13T09:41:25.461Z", "httpOnly": true, "originalMaxAge": 604800000}, "userId": "71a9e0c1-3727-4bc4-bda0-0f42b34dd858", "userRole": "superadmin", "userEmail": "admin@cdp.local"}	2026-01-17 21:20:11
mmyeFMkeFY3rKMDJSMmMY6tZ5MTCd8dn	{"cookie": {"path": "/", "secure": true, "expires": "2026-01-12T07:24:59.327Z", "httpOnly": true, "originalMaxAge": 604800000}, "userId": "4de53a0d-f805-4a27-85ca-9bfa51327fbc", "userRole": "admin", "userEmail": "anja.slivnik@tom-tailor.si"}	2026-01-13 09:38:06
K39FzLaVB4VYvlqpPVrJvMOqBarZdy0m	{"cookie": {"path": "/", "secure": false, "expires": "2026-01-06T11:58:04.627Z", "httpOnly": true, "originalMaxAge": 604800000}, "userId": "71a9e0c1-3727-4bc4-bda0-0f42b34dd858", "userRole": "superadmin", "userEmail": "admin@cdp.local"}	2026-01-13 11:41:45
uJzk3EVwvFGlLtILnvaRVkyOoLYo15W9	{"cookie": {"path": "/", "secure": false, "expires": "2026-01-13T14:48:01.202Z", "httpOnly": true, "originalMaxAge": 604800000}, "userId": "71a9e0c1-3727-4bc4-bda0-0f42b34dd858", "userRole": "superadmin", "userEmail": "admin@cdp.local"}	2026-01-19 07:43:47
\.


--
-- Name: users_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.users_id_seq', 55042, true);


--
-- Name: admin_users admin_users_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_users
    ADD CONSTRAINT admin_users_email_key UNIQUE (email);


--
-- Name: admin_users admin_users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_users
    ADD CONSTRAINT admin_users_pkey PRIMARY KEY (id);


--
-- Name: auth_users auth_users_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_users
    ADD CONSTRAINT auth_users_email_key UNIQUE (email);


--
-- Name: auth_users auth_users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_users
    ADD CONSTRAINT auth_users_pkey PRIMARY KEY (id);


--
-- Name: sessions sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_pkey PRIMARY KEY (sid);


--
-- Name: idx_session_expire; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_session_expire ON public.sessions USING btree (expire);


--
-- PostgreSQL database dump complete
--

\unrestrict hJqZa4Pjiqld0QyH9Ah2trKBtekpk1pIlOBim75HUVgz0QeVCRYFgES6TUzY6yY

