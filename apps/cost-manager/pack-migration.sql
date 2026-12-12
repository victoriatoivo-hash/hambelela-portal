-- Staged only. No purchases, orders or balances are replayed.
CREATE TABLE IF NOT EXISTS cw_piece_items (
 product_id BIGINT UNSIGNED PRIMARY KEY,
 piece VARCHAR(40) NOT NULL,
 specification VARCHAR(190) NOT NULL,
 stock_mode ENUM('shared','prepacked') NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS cw_piece_receipts (
 source_id BIGINT UNSIGNED PRIMARY KEY,
 product_id BIGINT UNSIGNED NOT NULL,
 cost_id BIGINT UNSIGNED NOT NULL,
 purchased INT UNSIGNED NOT NULL,
 multiplier INT UNSIGNED NOT NULL,
 received INT UNSIGNED NOT NULL,
 invoice VARCHAR(120) NOT NULL,
 FOREIGN KEY (product_id) REFERENCES cw_piece_items(product_id),
 CHECK(purchased>0 AND multiplier>0 AND received>0 AND received<=purchased*multiplier)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS cw_piece_packs (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 product_id BIGINT UNSIGNED NOT NULL,
 website_key VARCHAR(50) NOT NULL UNIQUE,
 sku VARCHAR(100) NOT NULL,
 pieces INT UNSIGNED NOT NULL,
 FOREIGN KEY (product_id) REFERENCES cw_piece_items(product_id),
 CHECK(pieces>0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS cw_piece_balances (
 location_id BIGINT UNSIGNED NOT NULL,
 product_id BIGINT UNSIGNED NOT NULL,
 pack_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
 available BIGINT NOT NULL,
 reconciliation VARCHAR(190) NOT NULL,
 PRIMARY KEY(location_id,product_id,pack_id),
 CHECK(available>=0)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS cw_piece_orders (
 order_key VARBINARY(120) PRIMARY KEY,
 revision INT UNSIGNED NOT NULL,
 lines_json LONGTEXT NOT NULL
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS cw_piece_events (
 event_key VARBINARY(190) PRIMARY KEY,
 order_key VARBINARY(120) NOT NULL,
 request_hash CHAR(64) NOT NULL,
 movements LONGTEXT NOT NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;
