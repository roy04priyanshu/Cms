-- NHPC Contract Management System (CMS) Database Schema
-- Designed for MySQL Server 8.0

CREATE DATABASE IF NOT EXISTS `nhpc_cms`;
USE `nhpc_cms`;

-- 1. Vendors Table
CREATE TABLE IF NOT EXISTS `vendors` (
  `vendor_id` INT NOT NULL AUTO_INCREMENT,
  `erp_ven_id` VARCHAR(50) NOT NULL,
  `vendor_name` VARCHAR(255) NOT NULL,
  `email` VARCHAR(100) DEFAULT NULL,
  `contact_no` VARCHAR(20) DEFAULT NULL,
  `contact_person_name` VARCHAR(100) DEFAULT NULL,
  `contact2_no` VARCHAR(20) DEFAULT NULL,
  `contact2_person_name` VARCHAR(100) DEFAULT NULL,
  `status` VARCHAR(50) DEFAULT 'Active',
  PRIMARY KEY (`vendor_id`),
  UNIQUE KEY `erp_ven_id` (`erp_ven_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 2. Contracts Table
CREATE TABLE IF NOT EXISTS `contracts` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `vendor_id` INT NOT NULL,
  `desc` TEXT,
  `erp_subcontract_no` VARCHAR(100) NOT NULL,
  `loa_date` DATE NOT NULL,
  `loa_no` VARCHAR(100) NOT NULL,
  `start_date` DATE NOT NULL,
  `contract_amount` DECIMAL(15,2) NOT NULL,
  `valid_upto` DATE NOT NULL,
  `extended_yn` CHAR(1) DEFAULT 'N',
  `total_ext_no` INT DEFAULT '0',
  `is_active_yn` CHAR(1) DEFAULT 'N' COMMENT 'N = Inactive (default on creation), Y = Activated',
  `terminated_yn` CHAR(1) DEFAULT 'N',
  `is_closed_yn` CHAR(1) DEFAULT 'N',
  `payment_status` VARCHAR(50) DEFAULT 'Pending',
  `payment_cycle` VARCHAR(50) DEFAULT NULL,
  `total_paid` DECIMAL(15,2) DEFAULT '0.00',
  PRIMARY KEY (`id`),
  UNIQUE KEY `erp_subcontract_no` (`erp_subcontract_no`),
  KEY `vendor_id` (`vendor_id`),
  CONSTRAINT `contracts_ibfk_1` FOREIGN KEY (`vendor_id`) REFERENCES `vendors` (`vendor_id`) ON DELETE RESTRICT,
  CONSTRAINT `chk_extension_flag_consistency` CHECK (
    ((`extended_yn` = 'N' AND `total_ext_no` = 0) OR (`extended_yn` = 'Y' AND `total_ext_no` > 0))
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 3. Performance Bank Guarantee (PBG) Table
CREATE TABLE IF NOT EXISTS `contract_pbg` (
  `contract_id` INT NOT NULL,
  `pbg_req` CHAR(1) DEFAULT 'Y',
  `pbg_sub_by` VARCHAR(255) DEFAULT NULL,
  `pbg_amount` DECIMAL(15,2) DEFAULT NULL,
  `pbg_no` VARCHAR(100) DEFAULT NULL,
  `pbg_type` VARCHAR(50) DEFAULT NULL,
  `pbg_sub_date` DATE DEFAULT NULL,
  `pbg_acc_date` DATE DEFAULT NULL,
  `bg_validity_date` DATE DEFAULT NULL,
  `bg_extended` CHAR(1) DEFAULT 'N',
  `nda_required` CHAR(1) DEFAULT 'N',
  `nda_submitted` CHAR(1) DEFAULT 'N',
  `renewal_pending` CHAR(1) DEFAULT 'N',
  `agreement_req` CHAR(1) DEFAULT 'Y',
  `agreement_date` DATE DEFAULT NULL,
  `integrity_pact_req` CHAR(1) DEFAULT 'Y',
  `integrity_pact_date` DATE DEFAULT NULL,
  `other_pack1_details` TEXT DEFAULT NULL,
  `other_pact1_date` DATE DEFAULT NULL,
  `other_pack2_details` TEXT DEFAULT NULL,
  `other_pact2_date` DATE DEFAULT NULL,
  PRIMARY KEY (`contract_id`),
  CONSTRAINT `contract_pbg_ibfk_1` FOREIGN KEY (`contract_id`) REFERENCES `contracts` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 4. Invoices Table
CREATE TABLE IF NOT EXISTS `invoices` (
  `invoice_id` INT NOT NULL AUTO_INCREMENT,
  `contract_id` INT NOT NULL,
  `invoice_no` VARCHAR(100) NOT NULL COMMENT 'Vendor Submitted Invoice Number',
  `invoice_date` DATE NOT NULL,
  `received_date` DATE NOT NULL,
  `gross_amount` DECIMAL(15,2) NOT NULL COMMENT 'Claimed Amount Before Internal Auditing Deductions',
  `tax_amount` DECIMAL(15,2) DEFAULT '0.00' COMMENT 'GST or applicable component',
  `total_invoice_amount` DECIMAL(15,2) GENERATED ALWAYS AS ((`gross_amount` + `tax_amount`)) STORED,
  `approval_status` VARCHAR(50) DEFAULT 'Pending Validation' COMMENT 'e.g., Pending, Approved, Rejected',
  PRIMARY KEY (`invoice_id`),
  UNIQUE KEY `invoice_no` (`invoice_no`),
  KEY `contract_id` (`contract_id`),
  CONSTRAINT `invoices_ibfk_1` FOREIGN KEY (`contract_id`) REFERENCES `contracts` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 5. Payments Table
CREATE TABLE IF NOT EXISTS `payments` (
  `pay_id` INT NOT NULL AUTO_INCREMENT,
  `invoice_id` INT NOT NULL COMMENT 'Ensures an invoice maps strictly to its disbursement tracking record',
  `process_date` DATE NOT NULL,
  `amount_processed` DECIMAL(15,2) NOT NULL COMMENT 'Audited/Approved base payment allocation',
  `ld_amt` DECIMAL(15,2) DEFAULT '0.00' COMMENT 'Liquidated Damages / Penalty Deductions',
  `other_deduction_detail` TEXT,
  `other_ded_amt` DECIMAL(15,2) DEFAULT '0.00',
  `tds_amt` DECIMAL(15,2) DEFAULT '0.00',
  `income_tax_amt` DECIMAL(15,2) DEFAULT '0.00',
  `net_pay` DECIMAL(15,2) GENERATED ALWAYS AS (((((`amount_processed` - `ld_amt`) - `other_ded_amt`) - `tds_amt`) - `income_tax_amt`)) STORED,
  `utr_no` VARCHAR(100) NOT NULL,
  `payment_date` DATE NOT NULL,
  `status` VARCHAR(50) DEFAULT 'Processed',
  PRIMARY KEY (`pay_id`),
  UNIQUE KEY `invoice_id` (`invoice_id`),
  CONSTRAINT `payments_ibfk_1` FOREIGN KEY (`invoice_id`) REFERENCES `invoices` (`invoice_id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 6. Extensions Table
CREATE TABLE IF NOT EXISTS `extensions` (
  `ext_id` INT NOT NULL AUTO_INCREMENT,
  `contract_id` INT NOT NULL,
  `ext_from_dt` DATE NOT NULL,
  `ext_to_date` DATE NOT NULL,
  `ext_amount` DECIMAL(15,2) DEFAULT '0.00',
  `change_order_no` VARCHAR(100) DEFAULT NULL,
  `change_order_date` DATE DEFAULT NULL,
  PRIMARY KEY (`ext_id`),
  KEY `contract_id` (`contract_id`),
  CONSTRAINT `extensions_ibfk_1` FOREIGN KEY (`contract_id`) REFERENCES `contracts` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 7. Contract Terminations Table
CREATE TABLE IF NOT EXISTS `contract_terminations` (
  `contract_id` INT NOT NULL,
  `termination_date` DATE NOT NULL,
  `termination_letter_no` VARCHAR(100) NOT NULL,
  PRIMARY KEY (`contract_id`),
  CONSTRAINT `contract_terminations_ibfk_1` FOREIGN KEY (`contract_id`) REFERENCES `contracts` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 8. Contract Documents Table
CREATE TABLE IF NOT EXISTS `contract_documents` (
  `doc_id`        INT           NOT NULL AUTO_INCREMENT,
  `contract_id`   INT           NOT NULL,
  `doc_name`      VARCHAR(255)  NOT NULL COMMENT 'Original filename shown to user',
  `doc_type`      VARCHAR(100)  DEFAULT NULL COMMENT 'e.g. LOA, PBG, Agreement, Invoice, Other',
  `file_path`     VARCHAR(500)  NOT NULL COMMENT 'Server-side relative path under /uploads',
  `file_size`     INT           DEFAULT NULL COMMENT 'Bytes',
  `mime_type`     VARCHAR(100)  DEFAULT NULL,
  `uploaded_by`   VARCHAR(150)  DEFAULT NULL,
  `uploaded_at`   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`doc_id`),
  KEY `contract_id` (`contract_id`),
  CONSTRAINT `contract_documents_ibfk_1`
    FOREIGN KEY (`contract_id`) REFERENCES `contracts` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 9. Users Table (for authentication)
CREATE TABLE IF NOT EXISTS `users` (
  `user_id` INT NOT NULL AUTO_INCREMENT,
  `username` VARCHAR(100) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `role` VARCHAR(50) DEFAULT 'viewer' COMMENT 'e.g., admin, manager, viewer',
  `full_name` VARCHAR(150) DEFAULT NULL,
  `status` VARCHAR(20) DEFAULT 'active' COMMENT 'active or inactive',
  PRIMARY KEY (`user_id`),
  UNIQUE KEY `username` (`username`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Default admin user (password: Admin@1234 — change immediately in production)
-- bcrypt hash of "Admin@1234" with saltRounds=12
INSERT IGNORE INTO `users` (`username`, `password_hash`, `role`, `full_name`, `status`)
VALUES (
  'admin',
  '$2b$12$cUEQikpmd0wWwE//IpVwde4/7rRlAFnLirswy8oaLQA.soAbYuwXm',
  'admin',
  'System Administrator',
  'active'
);
