INSERT INTO dim_location (location_key, location_id, nama, industri, status)
VALUES (1, 'A', 'Kost Tiga Dara Putri UGM', 'kost', 'operasional'),
       (2, 'B', 'Properti B (rencana)', 'kost', 'rencana');

INSERT INTO etl_source (id, nama, env_url, env_token, location_key, aktif)
VALUES (1, 'Operasional Properti A', 'TURSO_DATABASE_URL', 'TURSO_AUTH_TOKEN', 1, 1);
