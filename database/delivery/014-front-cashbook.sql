CREATE TABLE IF NOT EXISTS delivery_cashbook_start (
 id TINYINT UNSIGNED PRIMARY KEY,
 started_at DATETIME NOT NULL,
 activated_at DATETIME NOT NULL,
 history_loaded_at DATETIME NULL,
 opening_cents BIGINT UNSIGNED NULL,
 opened_at DATETIME NULL,
 opened_by INT NULL,
 FOREIGN KEY (opened_by) REFERENCES ops_employees(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
INSERT IGNORE INTO delivery_cashbook_start(id,started_at,activated_at)
 VALUES(1,'2026-11-30 22:00:00',UTC_TIMESTAMP());

CREATE TABLE IF NOT EXISTS delivery_cashbook_receipts (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 delivery_id BIGINT UNSIGNED NOT NULL,
 order_reference VARCHAR(190) NOT NULL,
 fee_snapshot_cents BIGINT UNSIGNED NOT NULL,
 amount_cents BIGINT UNSIGNED NOT NULL,
 note VARCHAR(500) NOT NULL,
 employee_id INT NOT NULL,
 received_at DATETIME NOT NULL,
 recorded_at DATETIME NOT NULL,
 source_receipt_id BIGINT UNSIGNED NULL UNIQUE,
 KEY cashbook_delivery(delivery_id,id),
 KEY cashbook_posted(recorded_at,id),
 FOREIGN KEY (delivery_id) REFERENCES delivery_jobs(id),
 FOREIGN KEY (employee_id) REFERENCES ops_employees(id),
 CHECK(amount_cents>0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS delivery_cashbook_expense_log (
 expense_id BIGINT UNSIGNED PRIMARY KEY,
 recorded_at DATETIME NOT NULL,
 FOREIGN KEY(expense_id) REFERENCES delivery_expenses(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS delivery_cashbook_bookkeeping_fees (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 bookkeeping_id BIGINT UNSIGNED NOT NULL,
 delivery_id BIGINT UNSIGNED NULL,
 order_reference VARCHAR(190) NOT NULL,
 amount_cents BIGINT UNSIGNED NOT NULL,
 received_at DATETIME NOT NULL,
 confirmed_at DATETIME NOT NULL,
 confirmed_by INT NOT NULL,
 source_reviewed TINYINT NOT NULL,
 UNIQUE KEY bookkeeping_fee_reference(bookkeeping_id,order_reference),
 KEY bookkeeping_delivery(delivery_id),
 FOREIGN KEY(delivery_id) REFERENCES delivery_jobs(id),
 FOREIGN KEY(confirmed_by) REFERENCES ops_employees(id),
 CHECK(amount_cents>0 OR source_reviewed=1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
