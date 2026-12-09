USE badgemanagement;

START TRANSACTION;

-- Twee bedrijven om later de afscherming tussen bedrijven te testen.
INSERT INTO companies (id, name)
VALUES
    (1, 'Cloudbedrijf Alpha'),
    (2, 'Hostingbedrijf Beta');

-- Twee datacenters.
INSERT INTO datacenters (id, name, address)
VALUES
    (1, 'Datacenter Leuven', 'Teststraat 1, Leuven'),
    (2, 'Datacenter Hasselt', 'Voorbeeldlaan 2, Hasselt');

-- Elk datacenter bevat twee zalen.
INSERT INTO rooms (id, datacenter_id, name)
VALUES
    (1, 1, 'Zaal A'),
    (2, 1, 'Zaal B'),
    (3, 2, 'Zaal C'),
    (4, 2, 'Zaal D');

-- Zalen waarin elk bedrijf serverruimte heeft.
INSERT INTO company_rooms (company_id, room_id)
VALUES
    (1, 1),
    (1, 2),
    (1, 3),
    (2, 2),
    (2, 4);

-- Bcrypt-hash van het wachtwoord Examen2026!
-- Alle onderstaande lokale testaccounts gebruiken dit wachtwoord.
SET @test_password_hash =
    '$2b$12$0jioOtusFMwVtdvEbgRqwOqvd9ARNpmB.b65b2uvMCnn0XGlswczW';

-- Gebruikers voor alle vijf rollen.
INSERT INTO users (
    id,
    company_id,
    first_name,
    last_name,
    email,
    password_hash,
    role,
    is_active
)
VALUES
    (
        1, NULL, 'Super', 'Admin',
        'superadmin@example.com',
        @test_password_hash, 'superadmin', TRUE
    ),
    (
        2, NULL, 'Noc', 'Beheerder',
        'noc@example.com',
        @test_password_hash, 'noc_admin', TRUE
    ),
    (
        3, NULL, 'Security', 'Medewerker',
        'security@example.com',
        @test_password_hash, 'security', TRUE
    ),
    (
        4, 1, 'An', 'Client',
        'client.alpha@example.com',
        @test_password_hash, 'client', TRUE
    ),
    (
        5, 1, 'Bram', 'Client',
        'client2.alpha@example.com',
        @test_password_hash, 'client', TRUE
    ),
    (
        6, 2, 'Celine', 'Client',
        'client.beta@example.com',
        @test_password_hash, 'client', TRUE
    ),
    (
        7, 1, 'Dirk', 'Badgeowner',
        'badgeowner.alpha@example.com',
        @test_password_hash, 'badgeowner', TRUE
    ),
    (
        8, 1, 'Eva', 'Tijdelijk',
        'temporary.alpha@example.com',
        @test_password_hash, 'badgeowner', TRUE
    ),
    (
        9, 2, 'Fien', 'Badgeowner',
        'badgeowner.beta@example.com',
        @test_password_hash, 'badgeowner', TRUE
    );

-- Drie badges: twee geldige en één verlopen tijdelijke badge.
INSERT INTO badges (
    id,
    user_id,
    company_id,
    code,
    badge_type,
    valid_from,
    valid_until,
    is_active
)
VALUES
    (
        1, 7, 1, 'ALPHA-001', 'permanent',
        DATE_SUB(NOW(), INTERVAL 1 DAY),
        NULL,
        TRUE
    ),
    (
        2, 8, 1, 'ALPHA-TEMP-001', 'temporary',
        DATE_SUB(NOW(), INTERVAL 7 DAY),
        DATE_SUB(NOW(), INTERVAL 1 DAY),
        TRUE
    ),
    (
        3, 9, 2, 'BETA-001', 'permanent',
        DATE_SUB(NOW(), INTERVAL 1 DAY),
        NULL,
        TRUE
    );

-- Elke badge krijgt toegang tot één specifieke zaal.
INSERT INTO badge_rooms (badge_id, room_id, company_id)
VALUES
    (1, 1, 1),
    (2, 1, 1),
    (3, 4, 2);

-- Bewaar de toegevoegde gegevens.
COMMIT;

-- Toon meteen hoeveel gegevens er nu in elke tabel staan.
SELECT 'companies' AS tabel, COUNT(*) AS aantal FROM companies
UNION ALL
SELECT 'users', COUNT(*) FROM users
UNION ALL
SELECT 'datacenters', COUNT(*) FROM datacenters
UNION ALL
SELECT 'rooms', COUNT(*) FROM rooms
UNION ALL
SELECT 'company_rooms', COUNT(*) FROM company_rooms
UNION ALL
SELECT 'badges', COUNT(*) FROM badges
UNION ALL
SELECT 'badge_rooms', COUNT(*) FROM badge_rooms;