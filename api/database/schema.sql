-- Database voor het beheer van toegangsbadges.
-- utf8mb4 ondersteunt onder andere accenten in namen.
CREATE DATABASE IF NOT EXISTS badgemanagement
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;

USE badgemanagement;

-- 1. Bedrijven waaraan clients en badgeowners gekoppeld zijn.
CREATE TABLE IF NOT EXISTS companies (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 2. Alle gebruikers staan samen in één tabel.
-- De rol bepaalt later welke acties de API toestaat.
-- Interne medewerkers hoeven niet aan een bedrijf gekoppeld te zijn.
CREATE TABLE IF NOT EXISTS users (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    company_id INT UNSIGNED NULL,
    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,
    email VARCHAR(190) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    phone VARCHAR(30) NULL,
    role ENUM(
        'superadmin',
        'noc_admin',
        'security',
        'client',
        'badgeowner'
    ) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    UNIQUE KEY uq_users_id_company (id, company_id),

    CONSTRAINT fk_users_company
        FOREIGN KEY (company_id)
        REFERENCES companies(id)
        ON DELETE RESTRICT
) ENGINE=InnoDB;

-- 3. Een datacenter kan meerdere zalen bevatten.
CREATE TABLE IF NOT EXISTS datacenters (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    address VARCHAR(255) NOT NULL
) ENGINE=InnoDB;

-- 4. Elke zaal behoort tot één datacenter.
CREATE TABLE IF NOT EXISTS rooms (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    datacenter_id INT UNSIGNED NOT NULL,
    name VARCHAR(100) NOT NULL,

    UNIQUE KEY uq_rooms_datacenter_name (datacenter_id, name),

    CONSTRAINT fk_rooms_datacenter
        FOREIGN KEY (datacenter_id)
        REFERENCES datacenters(id)
        ON DELETE RESTRICT
) ENGINE=InnoDB;

-- 5. Koppelt bedrijven aan de zalen waarin ze serverruimte hebben.
-- De samengestelde sleutel voorkomt dubbele koppelingen.
CREATE TABLE IF NOT EXISTS company_rooms (
    company_id INT UNSIGNED NOT NULL,
    room_id INT UNSIGNED NOT NULL,

    PRIMARY KEY (company_id, room_id),

    CONSTRAINT fk_company_rooms_company
        FOREIGN KEY (company_id)
        REFERENCES companies(id)
        ON DELETE CASCADE,

    CONSTRAINT fk_company_rooms_room
        FOREIGN KEY (room_id)
        REFERENCES rooms(id)
        ON DELETE CASCADE
) ENGINE=InnoDB;

-- 6. Eén badge per badgeowner in deze basisversie.
-- Een langdurige badge kan een lege einddatum hebben.
-- Bij een tijdelijke badge zal de API een einddatum verplichten.
CREATE TABLE IF NOT EXISTS badges (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id INT UNSIGNED NOT NULL UNIQUE,
    company_id INT UNSIGNED NOT NULL,
    code VARCHAR(100) NOT NULL UNIQUE,
    badge_type ENUM('permanent', 'temporary') NOT NULL,
    valid_from DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    valid_until DATETIME NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    UNIQUE KEY uq_badges_id_company (id, company_id),

    -- Het bedrijf van de badge moet overeenkomen met dat van de gebruiker.
    CONSTRAINT fk_badges_user_company
        FOREIGN KEY (user_id, company_id)
        REFERENCES users(id, company_id)
        ON DELETE CASCADE
) ENGINE=InnoDB;

-- 7. Legt vast welke zalen een badge daadwerkelijk mag openen.
-- Beide foreign keys samen voorkomen toegang tot een zaal
-- die niet aan het bedrijf van de badge gekoppeld is.
CREATE TABLE IF NOT EXISTS badge_rooms (
    badge_id INT UNSIGNED NOT NULL,
    room_id INT UNSIGNED NOT NULL,
    company_id INT UNSIGNED NOT NULL,

    PRIMARY KEY (badge_id, room_id),

    CONSTRAINT fk_badge_rooms_badge_company
        FOREIGN KEY (badge_id, company_id)
        REFERENCES badges(id, company_id)
        ON DELETE CASCADE,

    CONSTRAINT fk_badge_rooms_company_room
        FOREIGN KEY (company_id, room_id)
        REFERENCES company_rooms(company_id, room_id)
        ON DELETE CASCADE
) ENGINE=InnoDB;