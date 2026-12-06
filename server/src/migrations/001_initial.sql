-- Initial schema.
-- Money is stored as whole Rwandan francs (RWF), so there are no decimals.
-- Assignments, obligations and payments are never deleted by the application; a rider's
-- history stays intact when they are suspended or deactivated.

CREATE TABLE users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(190) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('super_admin','admin','operator') NOT NULL DEFAULT 'operator',
  active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_users_email (email)
) ENGINE=InnoDB;

CREATE TABLE motorcycles (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  registration_no VARCHAR(20) NOT NULL,
  make VARCHAR(60) NOT NULL,
  model VARCHAR(60) NOT NULL,
  year SMALLINT UNSIGNED NULL,
  colour VARCHAR(40) NULL,
  chassis_no VARCHAR(60) NULL,
  engine_no VARCHAR(60) NULL,
  purchase_price BIGINT UNSIGNED NULL,
  purchase_date DATE NULL,
  insurance_expiry DATE NULL,
  inspection_expiry DATE NULL,
  status ENUM('available','assigned','maintenance','inactive') NOT NULL DEFAULT 'available',
  notes TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_motorcycles_reg (registration_no),
  UNIQUE KEY uq_motorcycles_chassis (chassis_no)
) ENGINE=InnoDB;

CREATE TABLE riders (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(120) NOT NULL,
  phone VARCHAR(30) NOT NULL,
  national_id VARCHAR(40) NULL,
  address VARCHAR(255) NULL,
  licence_no VARCHAR(40) NULL,
  licence_expiry DATE NULL,
  emergency_name VARCHAR(120) NULL,
  emergency_phone VARCHAR(30) NULL,
  status ENUM('active','suspended','inactive') NOT NULL DEFAULT 'active',
  notes TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_riders_national_id (national_id)
) ENGINE=InnoDB;

-- One motorcycle per rider and one rider per motorcycle at a time. The generated columns are
-- NULL for ended assignments, and MySQL allows many NULLs in a unique index, so only open
-- assignments are constrained.
CREATE TABLE assignments (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  motorcycle_id INT UNSIGNED NOT NULL,
  rider_id INT UNSIGNED NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NULL,
  weekly_rate INT UNSIGNED NOT NULL,
  open_motorcycle TINYINT GENERATED ALWAYS AS (IF(end_date IS NULL, 1, NULL)) STORED,
  open_rider TINYINT GENERATED ALWAYS AS (IF(end_date IS NULL, 1, NULL)) STORED,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_assignments_open_motorcycle (motorcycle_id, open_motorcycle),
  UNIQUE KEY uq_assignments_open_rider (rider_id, open_rider),
  KEY ix_assignments_rider (rider_id),
  CONSTRAINT fk_assignments_motorcycle FOREIGN KEY (motorcycle_id) REFERENCES motorcycles(id),
  CONSTRAINT fk_assignments_rider FOREIGN KEY (rider_id) REFERENCES riders(id)
) ENGINE=InnoDB;

-- One charge per rider per week. The weekly rate is copied from the assignment, so later rate
-- changes never rewrite past charges.
CREATE TABLE weekly_obligations (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  assignment_id INT UNSIGNED NOT NULL,
  rider_id INT UNSIGNED NOT NULL,
  week_start DATE NOT NULL,
  due_date DATE NOT NULL,
  amount INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_obligations_rider_week (rider_id, week_start),
  KEY ix_obligations_assignment (assignment_id),
  CONSTRAINT fk_obligations_assignment FOREIGN KEY (assignment_id) REFERENCES assignments(id),
  CONSTRAINT fk_obligations_rider FOREIGN KEY (rider_id) REFERENCES riders(id)
) ENGINE=InnoDB;

-- A reference is unique per method, which blocks the same MoMo or bank transaction being recorded twice.
-- ref_key is NULL when there is no reference (cash), and MySQL allows many NULLs in a unique index.
CREATE TABLE payments (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  rider_id INT UNSIGNED NOT NULL,
  amount INT UNSIGNED NOT NULL,
  paid_on DATE NOT NULL,
  method ENUM('mtn_momo','airtel_money','cash','bank') NOT NULL,
  reference VARCHAR(80) NULL,
  ref_key VARCHAR(120) GENERATED ALWAYS AS (IF(reference IS NULL OR reference = '', NULL, CONCAT(method, ':', reference))) STORED,
  notes VARCHAR(255) NULL,
  recorded_by INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_payment_ref (ref_key),
  KEY ix_payments_rider (rider_id, paid_on),
  CONSTRAINT fk_payments_rider FOREIGN KEY (rider_id) REFERENCES riders(id),
  CONSTRAINT fk_payments_user FOREIGN KEY (recorded_by) REFERENCES users(id)
) ENGINE=InnoDB;

-- How each payment was applied to weekly obligations. Lets receipts and reports show exactly what a payment paid.
CREATE TABLE payment_allocations (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  payment_id INT UNSIGNED NOT NULL,
  obligation_id INT UNSIGNED NOT NULL,
  amount INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_allocation_pair (payment_id, obligation_id),
  KEY ix_allocations_obligation (obligation_id),
  CONSTRAINT fk_allocations_payment FOREIGN KEY (payment_id) REFERENCES payments(id),
  CONSTRAINT fk_allocations_obligation FOREIGN KEY (obligation_id) REFERENCES weekly_obligations(id)
) ENGINE=InnoDB;

-- Tables for later phases. Created now so the schema does not need to change when those modules are built.
CREATE TABLE expenses (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  expense_date DATE NOT NULL,
  category ENUM('fuel','repair','servicing','spare_parts','insurance','gps_subscription','other') NOT NULL,
  amount INT UNSIGNED NOT NULL,
  description VARCHAR(255) NOT NULL,
  motorcycle_id INT UNSIGNED NULL,
  receipt_path VARCHAR(255) NULL,
  recorded_by INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_expenses_date (expense_date),
  CONSTRAINT fk_expenses_motorcycle FOREIGN KEY (motorcycle_id) REFERENCES motorcycles(id),
  CONSTRAINT fk_expenses_user FOREIGN KEY (recorded_by) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE maintenance_records (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  motorcycle_id INT UNSIGNED NOT NULL,
  service_type VARCHAR(80) NOT NULL,
  service_date DATE NOT NULL,
  odometer_km INT UNSIGNED NULL,
  cost INT UNSIGNED NOT NULL DEFAULT 0,
  next_service_date DATE NULL,
  notes VARCHAR(255) NULL,
  recorded_by INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_maintenance_motorcycle (motorcycle_id, service_date),
  CONSTRAINT fk_maintenance_motorcycle FOREIGN KEY (motorcycle_id) REFERENCES motorcycles(id),
  CONSTRAINT fk_maintenance_user FOREIGN KEY (recorded_by) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE gps_devices (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  motorcycle_id INT UNSIGNED NOT NULL,
  provider VARCHAR(40) NOT NULL,
  device_ref VARCHAR(80) NOT NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_gps_motorcycle (motorcycle_id),
  UNIQUE KEY uq_gps_device (provider, device_ref),
  CONSTRAINT fk_gps_devices_motorcycle FOREIGN KEY (motorcycle_id) REFERENCES motorcycles(id)
) ENGINE=InnoDB;

CREATE TABLE gps_positions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  motorcycle_id INT UNSIGNED NOT NULL,
  latitude DECIMAL(9,6) NOT NULL,
  longitude DECIMAL(9,6) NOT NULL,
  speed_kmh DECIMAL(5,1) NULL,
  recorded_at DATETIME NOT NULL,
  received_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_gps_motorcycle_time (motorcycle_id, recorded_at),
  CONSTRAINT fk_gps_positions_motorcycle FOREIGN KEY (motorcycle_id) REFERENCES motorcycles(id)
) ENGINE=InnoDB;

-- Append-only record of changes. Financial actions are written in the same transaction as the change.
CREATE TABLE audit_log (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NULL,
  action VARCHAR(60) NOT NULL,
  entity VARCHAR(40) NOT NULL,
  entity_id VARCHAR(60) NOT NULL,
  details JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_audit_entity (entity, entity_id),
  KEY ix_audit_created (created_at)
) ENGINE=InnoDB;
