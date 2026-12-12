-- CreateTable
CREATE TABLE `guilds` (
    `id` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `users` (
    `id` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `email` VARCHAR(191) NULL,
    `role` ENUM('ADMIN', 'CLIENT') NOT NULL DEFAULT 'CLIENT',
    `active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `removed_at` DATETIME(3) NULL,
    `admin_role_id` VARCHAR(191) NULL,

    UNIQUE INDEX `users_email_key`(`email`),
    INDEX `users_admin_role_id_idx`(`admin_role_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `password_credentials` (
    `user_id` VARCHAR(191) NOT NULL,
    `password_hash` VARCHAR(191) NOT NULL,

    PRIMARY KEY (`user_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `web_sessions` (
    `token_hash` VARCHAR(191) NOT NULL,
    `user_id` VARCHAR(191) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `expires_at` DATETIME(3) NOT NULL,

    INDEX `web_sessions_user_id_idx`(`user_id`),
    INDEX `web_sessions_expires_at_idx`(`expires_at`),
    PRIMARY KEY (`token_hash`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `guild_assignments` (
    `guild_id` VARCHAR(191) NOT NULL,
    `user_id` VARCHAR(191) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `guild_assignments_user_id_idx`(`user_id`),
    PRIMARY KEY (`guild_id`, `user_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `audit_events` (
    `id` VARCHAR(191) NOT NULL,
    `user_id` VARCHAR(191) NULL,
    `guild_id` VARCHAR(191) NULL,
    `action` VARCHAR(191) NOT NULL,
    `detail` LONGTEXT NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `audit_events_created_at_idx`(`created_at`),
    INDEX `audit_events_guild_id_idx`(`guild_id`),
    INDEX `audit_events_user_id_idx`(`user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `guild_command_settings` (
    `guild_id` VARCHAR(191) NOT NULL,
    `mode` ENUM('SLASH', 'PREFIX', 'BOTH') NOT NULL DEFAULT 'SLASH',
    `prefix` VARCHAR(191) NOT NULL DEFAULT '!',
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`guild_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `features` (
    `code` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `description` LONGTEXT NOT NULL,

    PRIMARY KEY (`code`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `plans` (
    `id` VARCHAR(191) NOT NULL,
    `code` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `description` LONGTEXT NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `plans_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `plan_features` (
    `plan_id` VARCHAR(191) NOT NULL,
    `feature_code` VARCHAR(191) NOT NULL,

    INDEX `plan_features_feature_code_idx`(`feature_code`),
    PRIMARY KEY (`plan_id`, `feature_code`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `plan_prices` (
    `id` VARCHAR(191) NOT NULL,
    `plan_id` VARCHAR(191) NOT NULL,
    `amount_cents` INTEGER NOT NULL,
    `every_months` INTEGER NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `plan_prices_plan_id_created_at_idx`(`plan_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `subscriptions` (
    `id` VARCHAR(191) NOT NULL,
    `guild_id` VARCHAR(191) NOT NULL,
    `user_id` VARCHAR(191) NOT NULL,
    `price_id` VARCHAR(191) NOT NULL,
    `provider_id` VARCHAR(191) NULL,
    `checkout_url` LONGTEXT NULL,
    `status` ENUM('CREATING', 'PENDING', 'AUTHORIZED', 'PAUSED', 'CANCELLED', 'FAILED') NOT NULL DEFAULT 'CREATING',
    `provider_updated_at` DATETIME(3) NULL,
    `last_synced_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `subscriptions_provider_id_key`(`provider_id`),
    INDEX `subscriptions_guild_id_created_at_idx`(`guild_id`, `created_at`),
    INDEX `subscriptions_user_id_idx`(`user_id`),
    INDEX `subscriptions_price_id_idx`(`price_id`),
    INDEX `subscriptions_last_synced_at_idx`(`last_synced_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `subscription_leases` (
    `guild_id` VARCHAR(191) NOT NULL,
    `subscription_id` VARCHAR(191) NULL,

    UNIQUE INDEX `subscription_leases_subscription_id_key`(`subscription_id`),
    PRIMARY KEY (`guild_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `billing_invoices` (
    `id` VARCHAR(191) NOT NULL,
    `subscription_id` VARCHAR(191) NOT NULL,
    `payment_id` VARCHAR(191) NULL,
    `status` VARCHAR(191) NOT NULL,
    `due_at` DATETIME(3) NOT NULL,
    `provider_updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `billing_invoices_payment_id_key`(`payment_id`),
    INDEX `billing_invoices_subscription_id_due_at_idx`(`subscription_id`, `due_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `billing_webhooks` (
    `key` VARCHAR(191) NOT NULL,
    `topic` VARCHAR(191) NOT NULL,
    `resource_id` VARCHAR(191) NOT NULL,
    `processed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `discord_accounts` (
    `user_id` VARCHAR(191) NOT NULL,
    `discord_id` VARCHAR(191) NOT NULL,
    `username` VARCHAR(191) NULL,
    `access_token` LONGTEXT NOT NULL,
    `refresh_token` LONGTEXT NOT NULL,
    `expires_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `discord_accounts_discord_id_key`(`discord_id`),
    PRIMARY KEY (`user_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `client_profiles` (
    `user_id` VARCHAR(191) NOT NULL,
    `company` VARCHAR(191) NULL,
    `phone` VARCHAR(191) NULL,
    `notes` LONGTEXT NULL,

    PRIMARY KEY (`user_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `guild_profiles` (
    `guild_id` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `icon_url` LONGTEXT NULL,
    `members` INTEGER NULL,
    `owner_discord_id` VARCHAR(191) NULL,
    `observed_at` DATETIME(3) NOT NULL,

    INDEX `guild_profiles_owner_discord_id_idx`(`owner_discord_id`),
    PRIMARY KEY (`guild_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `oauth_attempts` (
    `state_hash` VARCHAR(191) NOT NULL,
    `browser_hash` VARCHAR(191) NOT NULL,
    `verifier` VARCHAR(191) NOT NULL,
    `action` VARCHAR(191) NOT NULL,
    `guild_id` VARCHAR(191) NULL,
    `session_hash` VARCHAR(191) NULL,
    `expires_at` DATETIME(3) NOT NULL,

    INDEX `oauth_attempts_expires_at_idx`(`expires_at`),
    INDEX `oauth_attempts_session_hash_idx`(`session_hash`),
    PRIMARY KEY (`state_hash`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `admin_access_requests` (
    `id` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `email` VARCHAR(191) NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'PENDING',
    `reviewed_by_id` VARCHAR(191) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `reviewed_at` DATETIME(3) NULL,

    UNIQUE INDEX `admin_access_requests_email_key`(`email`),
    INDEX `admin_access_requests_reviewed_by_id_idx`(`reviewed_by_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `admin_invites` (
    `token_hash` VARCHAR(191) NOT NULL,
    `request_id` VARCHAR(191) NOT NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `issued_at` DATETIME(3) NULL,
    `used_at` DATETIME(3) NULL,
    `revoked_at` DATETIME(3) NULL,
    `admin_role_id` VARCHAR(191) NULL,

    UNIQUE INDEX `admin_invites_request_id_key`(`request_id`),
    INDEX `admin_invites_admin_role_id_idx`(`admin_role_id`),
    PRIMARY KEY (`token_hash`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `admin_roles` (
    `id` VARCHAR(191) NOT NULL,
    `code` VARCHAR(191) NULL,
    `name` VARCHAR(191) NOT NULL,
    `description` LONGTEXT NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `admin_roles_code_key`(`code`),
    UNIQUE INDEX `admin_roles_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `admin_permissions` (
    `code` VARCHAR(191) NOT NULL,

    PRIMARY KEY (`code`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `admin_role_permissions` (
    `role_id` VARCHAR(191) NOT NULL,
    `permission_code` VARCHAR(191) NOT NULL,

    INDEX `admin_role_permissions_permission_code_idx`(`permission_code`),
    PRIMARY KEY (`role_id`, `permission_code`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `password_resets` (
    `token_hash` VARCHAR(191) NOT NULL,
    `user_id` VARCHAR(191) NOT NULL,
    `expires_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `password_resets_user_id_key`(`user_id`),
    PRIMARY KEY (`token_hash`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `user_billing_contacts` (
    `user_id` VARCHAR(191) NOT NULL,
    `email` VARCHAR(191) NOT NULL,

    PRIMARY KEY (`user_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `support_categories` (
    `code` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,

    PRIMARY KEY (`code`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `support_statuses` (
    `code` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,

    PRIMARY KEY (`code`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `support_tickets` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `client_id` VARCHAR(191) NOT NULL,
    `guild_id` VARCHAR(191) NULL,
    `assignee_id` VARCHAR(191) NULL,
    `category_code` VARCHAR(191) NOT NULL,
    `status_code` VARCHAR(191) NOT NULL DEFAULT 'OPEN',
    `subject` VARCHAR(191) NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `resolved_at` DATETIME(3) NULL,

    INDEX `support_tickets_client_id_updated_at_idx`(`client_id`, `updated_at`),
    INDEX `support_tickets_assignee_id_status_code_idx`(`assignee_id`, `status_code`),
    INDEX `support_tickets_guild_id_idx`(`guild_id`),
    INDEX `support_tickets_category_code_idx`(`category_code`),
    INDEX `support_tickets_status_code_updated_at_idx`(`status_code`, `updated_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `support_messages` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `ticket_id` INTEGER NOT NULL,
    `author_id` VARCHAR(191) NOT NULL,
    `kind` ENUM('PUBLIC', 'INTERNAL') NOT NULL DEFAULT 'PUBLIC',
    `body` LONGTEXT NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `support_messages_ticket_id_id_idx`(`ticket_id`, `id`),
    INDEX `support_messages_author_id_idx`(`author_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- AddForeignKey
ALTER TABLE `users` ADD CONSTRAINT `users_admin_role_id_fkey` FOREIGN KEY (`admin_role_id`) REFERENCES `admin_roles`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `password_credentials` ADD CONSTRAINT `password_credentials_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `web_sessions` ADD CONSTRAINT `web_sessions_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `guild_assignments` ADD CONSTRAINT `guild_assignments_guild_id_fkey` FOREIGN KEY (`guild_id`) REFERENCES `guilds`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `guild_assignments` ADD CONSTRAINT `guild_assignments_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `audit_events` ADD CONSTRAINT `audit_events_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `audit_events` ADD CONSTRAINT `audit_events_guild_id_fkey` FOREIGN KEY (`guild_id`) REFERENCES `guilds`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `guild_command_settings` ADD CONSTRAINT `guild_command_settings_guild_id_fkey` FOREIGN KEY (`guild_id`) REFERENCES `guilds`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `plan_features` ADD CONSTRAINT `plan_features_plan_id_fkey` FOREIGN KEY (`plan_id`) REFERENCES `plans`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `plan_features` ADD CONSTRAINT `plan_features_feature_code_fkey` FOREIGN KEY (`feature_code`) REFERENCES `features`(`code`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `plan_prices` ADD CONSTRAINT `plan_prices_plan_id_fkey` FOREIGN KEY (`plan_id`) REFERENCES `plans`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `subscriptions` ADD CONSTRAINT `subscriptions_guild_id_fkey` FOREIGN KEY (`guild_id`) REFERENCES `guilds`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `subscriptions` ADD CONSTRAINT `subscriptions_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `subscriptions` ADD CONSTRAINT `subscriptions_price_id_fkey` FOREIGN KEY (`price_id`) REFERENCES `plan_prices`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `subscription_leases` ADD CONSTRAINT `subscription_leases_guild_id_fkey` FOREIGN KEY (`guild_id`) REFERENCES `guilds`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `subscription_leases` ADD CONSTRAINT `subscription_leases_subscription_id_fkey` FOREIGN KEY (`subscription_id`) REFERENCES `subscriptions`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `billing_invoices` ADD CONSTRAINT `billing_invoices_subscription_id_fkey` FOREIGN KEY (`subscription_id`) REFERENCES `subscriptions`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `discord_accounts` ADD CONSTRAINT `discord_accounts_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `client_profiles` ADD CONSTRAINT `client_profiles_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `guild_profiles` ADD CONSTRAINT `guild_profiles_guild_id_fkey` FOREIGN KEY (`guild_id`) REFERENCES `guilds`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `oauth_attempts` ADD CONSTRAINT `oauth_attempts_session_hash_fkey` FOREIGN KEY (`session_hash`) REFERENCES `web_sessions`(`token_hash`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `admin_access_requests` ADD CONSTRAINT `admin_access_requests_reviewed_by_id_fkey` FOREIGN KEY (`reviewed_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `admin_invites` ADD CONSTRAINT `admin_invites_admin_role_id_fkey` FOREIGN KEY (`admin_role_id`) REFERENCES `admin_roles`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `admin_invites` ADD CONSTRAINT `admin_invites_request_id_fkey` FOREIGN KEY (`request_id`) REFERENCES `admin_access_requests`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `admin_role_permissions` ADD CONSTRAINT `admin_role_permissions_role_id_fkey` FOREIGN KEY (`role_id`) REFERENCES `admin_roles`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `admin_role_permissions` ADD CONSTRAINT `admin_role_permissions_permission_code_fkey` FOREIGN KEY (`permission_code`) REFERENCES `admin_permissions`(`code`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `password_resets` ADD CONSTRAINT `password_resets_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `user_billing_contacts` ADD CONSTRAINT `user_billing_contacts_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `support_tickets` ADD CONSTRAINT `support_tickets_client_id_fkey` FOREIGN KEY (`client_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `support_tickets` ADD CONSTRAINT `support_tickets_guild_id_fkey` FOREIGN KEY (`guild_id`) REFERENCES `guilds`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `support_tickets` ADD CONSTRAINT `support_tickets_assignee_id_fkey` FOREIGN KEY (`assignee_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `support_tickets` ADD CONSTRAINT `support_tickets_category_code_fkey` FOREIGN KEY (`category_code`) REFERENCES `support_categories`(`code`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `support_tickets` ADD CONSTRAINT `support_tickets_status_code_fkey` FOREIGN KEY (`status_code`) REFERENCES `support_statuses`(`code`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `support_messages` ADD CONSTRAINT `support_messages_ticket_id_fkey` FOREIGN KEY (`ticket_id`) REFERENCES `support_tickets`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `support_messages` ADD CONSTRAINT `support_messages_author_id_fkey` FOREIGN KEY (`author_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- Initial catalog, equivalent to SQLite migrations.
INSERT INTO `features` (`code`,`name`,`description`) VALUES (CONVERT(0x435553544f4d5f505245464958 USING utf8mb4),CONVERT(0x5072656669786f20706572736f6e616c697a61646f USING utf8mb4),CONVERT(0x4162726972206f20636f6d616e646f20616a75646120636f6d20756d207072656669786f20636f6e6669677572c3a176656c20706f72207365727669646f722e USING utf8mb4));
INSERT INTO `features` (`code`,`name`,`description`) VALUES (CONVERT(0x41435449564954595f4558504f5254 USING utf8mb4),CONVERT(0x4578706f727461c3a7c3a36f2064652068697374c3b37269636f USING utf8mb4),CONVERT(0x426169786172206174c3a920312e303030206576656e746f7320646f207365727669646f7220656d20756d206172717569766f204a534f4e2e USING utf8mb4));
INSERT INTO `plans` (`id`,`code`,`name`,`description`,`active`,`created_at`) VALUES (CONVERT(0x6e696d626f2d66726565 USING utf8mb4),CONVERT(0x46524545 USING utf8mb4),CONVERT(0x46726565 USING utf8mb4),CONVERT(0x4f20657373656e6369616c207061726120636f6e6563746172206520636f6e666967757261722073756120636f6d756e69646164652e USING utf8mb4),1,CONVERT(0x323032362d31322d31322031373a30303a35392e303030 USING utf8mb4));
INSERT INTO `plans` (`id`,`code`,`name`,`description`,`active`,`created_at`) VALUES (CONVERT(0x6e696d626f2d7072656d69756d USING utf8mb4),CONVERT(0x5052454d49554d USING utf8mb4),CONVERT(0x5072656d69756d USING utf8mb4),CONVERT(0x546f646f73206f73207265637572736f73206174756169732065206578706f727461c3a7c3a36f20646f2068697374c3b37269636f20706f72207365727669646f722e USING utf8mb4),1,CONVERT(0x323032362d31322d31322031373a30303a35392e303030 USING utf8mb4));
INSERT INTO `plan_prices` (`id`,`plan_id`,`amount_cents`,`every_months`,`created_at`) VALUES (CONVERT(0x6e696d626f2d7072656d69756d2d746573742d7072696365 USING utf8mb4),CONVERT(0x6e696d626f2d7072656d69756d USING utf8mb4),1,1,CONVERT(0x323032362d31322d31322031373a30303a35392e303030 USING utf8mb4));
INSERT INTO `plan_features` (`plan_id`,`feature_code`) VALUES (CONVERT(0x6e696d626f2d66726565 USING utf8mb4),CONVERT(0x435553544f4d5f505245464958 USING utf8mb4));
INSERT INTO `plan_features` (`plan_id`,`feature_code`) VALUES (CONVERT(0x6e696d626f2d7072656d69756d USING utf8mb4),CONVERT(0x435553544f4d5f505245464958 USING utf8mb4));
INSERT INTO `plan_features` (`plan_id`,`feature_code`) VALUES (CONVERT(0x6e696d626f2d7072656d69756d USING utf8mb4),CONVERT(0x41435449564954595f4558504f5254 USING utf8mb4));
INSERT INTO `admin_roles` (`id`,`code`,`name`,`description`,`active`,`created_at`) VALUES (CONVERT(0x676572656e636961 USING utf8mb4),CONVERT(0x474552454e434941 USING utf8mb4),CONVERT(0x476572c3aa6e636961 USING utf8mb4),CONVERT(0x47657374c3a36f206f7065726163696f6e616c20646520636c69656e7465732c207365727669646f7265732c20706c616e6f73206520617469766964616465733b20636f6e73756c746120646120657175697065206520646520617475616c697a61c3a7c3b565732e USING utf8mb4),1,CONVERT(0x323032362d31322d31322031373a30303a35392e303030 USING utf8mb4));
INSERT INTO `admin_roles` (`id`,`code`,`name`,`description`,`active`,`created_at`) VALUES (CONVERT(0x7375706f727465 USING utf8mb4),CONVERT(0x5355504f525445 USING utf8mb4),CONVERT(0x5375706f727465 USING utf8mb4),CONVERT(0x436f6e73756c746120646520636c69656e7465732065207365727669646f7265732c20656469c3a7c3a36f20646520636f6e7461746f73206520616e6f7461c3a7c3b565732e USING utf8mb4),1,CONVERT(0x323032362d31322d31322031373a30303a35392e303030 USING utf8mb4));
INSERT INTO `admin_roles` (`id`,`code`,`name`,`description`,`active`,`created_at`) VALUES (CONVERT(0x66696e616e636569726f USING utf8mb4),CONVERT(0x46494e414e434549524f USING utf8mb4),CONVERT(0x46696e616e636569726f USING utf8mb4),CONVERT(0x47657374c3a36f20646520706c616e6f732c20617373696e617475726173206520636f6272616ec3a761732e USING utf8mb4),1,CONVERT(0x323032362d31322d31322031373a30303a35392e303030 USING utf8mb4));
INSERT INTO `admin_roles` (`id`,`code`,`name`,`description`,`active`,`created_at`) VALUES (CONVERT(0x61756469746f72 USING utf8mb4),CONVERT(0x41554449544f52 USING utf8mb4),CONVERT(0x41756469746f72 USING utf8mb4),CONVERT(0x436f6e73756c746120646173206174697669646164657320646f20706f7274616c2e USING utf8mb4),1,CONVERT(0x323032362d31322d31322031373a30303a35392e303030 USING utf8mb4));
INSERT INTO `admin_roles` (`id`,`code`,`name`,`description`,`active`,`created_at`) VALUES (CONVERT(0x61646d696e6973747261646f72 USING utf8mb4),CONVERT(0x41444d494e4953545241444f52 USING utf8mb4),CONVERT(0x41646d696e6973747261646f72 USING utf8mb4),CONVERT(0x436f6e74726f6c6520636f6d706c65746f20646f204e696d626f2c206461206571756970652c20646f7320636172676f7320652064617320617475616c697a61c3a7c3b565732e USING utf8mb4),1,CONVERT(0x323032362d31322d31322031373a30303a35392e303030 USING utf8mb4));
INSERT INTO `admin_permissions` (`code`) VALUES (CONVERT(0x534552564552535f56494557 USING utf8mb4));
INSERT INTO `admin_permissions` (`code`) VALUES (CONVERT(0x434c49454e54535f56494557 USING utf8mb4));
INSERT INTO `admin_permissions` (`code`) VALUES (CONVERT(0x434c49454e54535f435245415445 USING utf8mb4));
INSERT INTO `admin_permissions` (`code`) VALUES (CONVERT(0x434c49454e54535f45444954 USING utf8mb4));
INSERT INTO `admin_permissions` (`code`) VALUES (CONVERT(0x434c49454e54535f414343455353 USING utf8mb4));
INSERT INTO `admin_permissions` (`code`) VALUES (CONVERT(0x42494c4c494e475f56494557 USING utf8mb4));
INSERT INTO `admin_permissions` (`code`) VALUES (CONVERT(0x504c414e535f435245415445 USING utf8mb4));
INSERT INTO `admin_permissions` (`code`) VALUES (CONVERT(0x504c414e535f45444954 USING utf8mb4));
INSERT INTO `admin_permissions` (`code`) VALUES (CONVERT(0x535542534352495054494f4e535f53594e43 USING utf8mb4));
INSERT INTO `admin_permissions` (`code`) VALUES (CONVERT(0x535542534352495054494f4e535f43414e43454c USING utf8mb4));
INSERT INTO `admin_permissions` (`code`) VALUES (CONVERT(0x41435449564954595f56494557 USING utf8mb4));
INSERT INTO `admin_permissions` (`code`) VALUES (CONVERT(0x41435449564954595f4558504f5254 USING utf8mb4));
INSERT INTO `admin_permissions` (`code`) VALUES (CONVERT(0x555044415445535f56494557 USING utf8mb4));
INSERT INTO `admin_permissions` (`code`) VALUES (CONVERT(0x555044415445535f4150504c59 USING utf8mb4));
INSERT INTO `admin_permissions` (`code`) VALUES (CONVERT(0x5445414d5f56494557 USING utf8mb4));
INSERT INTO `admin_permissions` (`code`) VALUES (CONVERT(0x5445414d5f4d414e414745 USING utf8mb4));
INSERT INTO `admin_permissions` (`code`) VALUES (CONVERT(0x524f4c45535f4d414e414745 USING utf8mb4));
INSERT INTO `admin_permissions` (`code`) VALUES (CONVERT(0x535550504f52545f56494557 USING utf8mb4));
INSERT INTO `admin_permissions` (`code`) VALUES (CONVERT(0x535550504f52545f5245504c59 USING utf8mb4));
INSERT INTO `admin_permissions` (`code`) VALUES (CONVERT(0x535550504f52545f41535349474e USING utf8mb4));
INSERT INTO `admin_permissions` (`code`) VALUES (CONVERT(0x5052454d49554d5f5245434f564552 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x7375706f727465 USING utf8mb4),CONVERT(0x534552564552535f56494557 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x7375706f727465 USING utf8mb4),CONVERT(0x434c49454e54535f56494557 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x7375706f727465 USING utf8mb4),CONVERT(0x434c49454e54535f45444954 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x66696e616e636569726f USING utf8mb4),CONVERT(0x534552564552535f56494557 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x66696e616e636569726f USING utf8mb4),CONVERT(0x42494c4c494e475f56494557 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x66696e616e636569726f USING utf8mb4),CONVERT(0x504c414e535f435245415445 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x66696e616e636569726f USING utf8mb4),CONVERT(0x504c414e535f45444954 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x66696e616e636569726f USING utf8mb4),CONVERT(0x535542534352495054494f4e535f53594e43 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x66696e616e636569726f USING utf8mb4),CONVERT(0x535542534352495054494f4e535f43414e43454c USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x61756469746f72 USING utf8mb4),CONVERT(0x41435449564954595f56494557 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x61646d696e6973747261646f72 USING utf8mb4),CONVERT(0x534552564552535f56494557 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x61646d696e6973747261646f72 USING utf8mb4),CONVERT(0x434c49454e54535f56494557 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x61646d696e6973747261646f72 USING utf8mb4),CONVERT(0x434c49454e54535f435245415445 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x61646d696e6973747261646f72 USING utf8mb4),CONVERT(0x434c49454e54535f45444954 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x61646d696e6973747261646f72 USING utf8mb4),CONVERT(0x434c49454e54535f414343455353 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x61646d696e6973747261646f72 USING utf8mb4),CONVERT(0x42494c4c494e475f56494557 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x61646d696e6973747261646f72 USING utf8mb4),CONVERT(0x504c414e535f435245415445 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x61646d696e6973747261646f72 USING utf8mb4),CONVERT(0x504c414e535f45444954 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x61646d696e6973747261646f72 USING utf8mb4),CONVERT(0x535542534352495054494f4e535f53594e43 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x61646d696e6973747261646f72 USING utf8mb4),CONVERT(0x535542534352495054494f4e535f43414e43454c USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x61646d696e6973747261646f72 USING utf8mb4),CONVERT(0x41435449564954595f56494557 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x61646d696e6973747261646f72 USING utf8mb4),CONVERT(0x41435449564954595f4558504f5254 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x61646d696e6973747261646f72 USING utf8mb4),CONVERT(0x555044415445535f56494557 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x61646d696e6973747261646f72 USING utf8mb4),CONVERT(0x555044415445535f4150504c59 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x61646d696e6973747261646f72 USING utf8mb4),CONVERT(0x5445414d5f56494557 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x61646d696e6973747261646f72 USING utf8mb4),CONVERT(0x5445414d5f4d414e414745 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x61646d696e6973747261646f72 USING utf8mb4),CONVERT(0x524f4c45535f4d414e414745 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x676572656e636961 USING utf8mb4),CONVERT(0x534552564552535f56494557 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x676572656e636961 USING utf8mb4),CONVERT(0x434c49454e54535f56494557 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x676572656e636961 USING utf8mb4),CONVERT(0x434c49454e54535f435245415445 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x676572656e636961 USING utf8mb4),CONVERT(0x434c49454e54535f45444954 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x676572656e636961 USING utf8mb4),CONVERT(0x434c49454e54535f414343455353 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x676572656e636961 USING utf8mb4),CONVERT(0x42494c4c494e475f56494557 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x676572656e636961 USING utf8mb4),CONVERT(0x504c414e535f435245415445 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x676572656e636961 USING utf8mb4),CONVERT(0x504c414e535f45444954 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x676572656e636961 USING utf8mb4),CONVERT(0x535542534352495054494f4e535f53594e43 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x676572656e636961 USING utf8mb4),CONVERT(0x535542534352495054494f4e535f43414e43454c USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x676572656e636961 USING utf8mb4),CONVERT(0x41435449564954595f56494557 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x676572656e636961 USING utf8mb4),CONVERT(0x41435449564954595f4558504f5254 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x676572656e636961 USING utf8mb4),CONVERT(0x555044415445535f56494557 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x676572656e636961 USING utf8mb4),CONVERT(0x5445414d5f56494557 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x61646d696e6973747261646f72 USING utf8mb4),CONVERT(0x535550504f52545f56494557 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x676572656e636961 USING utf8mb4),CONVERT(0x535550504f52545f56494557 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x7375706f727465 USING utf8mb4),CONVERT(0x535550504f52545f56494557 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x61646d696e6973747261646f72 USING utf8mb4),CONVERT(0x535550504f52545f5245504c59 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x676572656e636961 USING utf8mb4),CONVERT(0x535550504f52545f5245504c59 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x7375706f727465 USING utf8mb4),CONVERT(0x535550504f52545f5245504c59 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x61646d696e6973747261646f72 USING utf8mb4),CONVERT(0x535550504f52545f41535349474e USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x676572656e636961 USING utf8mb4),CONVERT(0x535550504f52545f41535349474e USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x61646d696e6973747261646f72 USING utf8mb4),CONVERT(0x5052454d49554d5f5245434f564552 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x676572656e636961 USING utf8mb4),CONVERT(0x5052454d49554d5f5245434f564552 USING utf8mb4));
INSERT INTO `admin_role_permissions` (`role_id`,`permission_code`) VALUES (CONVERT(0x7375706f727465 USING utf8mb4),CONVERT(0x5052454d49554d5f5245434f564552 USING utf8mb4));
INSERT INTO `support_categories` (`code`,`name`) VALUES (CONVERT(0x544543484e4943414c USING utf8mb4),CONVERT(0x50726f626c656d612074c3a9636e69636f USING utf8mb4));
INSERT INTO `support_categories` (`code`,`name`) VALUES (CONVERT(0x42494c4c494e47 USING utf8mb4),CONVERT(0x506167616d656e746f206520617373696e6174757261 USING utf8mb4));
INSERT INTO `support_categories` (`code`,`name`) VALUES (CONVERT(0x5155455354494f4e USING utf8mb4),CONVERT(0x44c3ba76696461 USING utf8mb4));
INSERT INTO `support_categories` (`code`,`name`) VALUES (CONVERT(0x4f54484552 USING utf8mb4),CONVERT(0x4f7574726f20617373756e746f USING utf8mb4));
INSERT INTO `support_statuses` (`code`,`name`) VALUES (CONVERT(0x4f50454e USING utf8mb4),CONVERT(0x41626572746f USING utf8mb4));
INSERT INTO `support_statuses` (`code`,`name`) VALUES (CONVERT(0x494e5f50524f4752455353 USING utf8mb4),CONVERT(0x456d206174656e64696d656e746f USING utf8mb4));
INSERT INTO `support_statuses` (`code`,`name`) VALUES (CONVERT(0x57414954494e475f435553544f4d4552 USING utf8mb4),CONVERT(0x416775617264616e646f20636c69656e7465 USING utf8mb4));
INSERT INTO `support_statuses` (`code`,`name`) VALUES (CONVERT(0x5245534f4c564544 USING utf8mb4),CONVERT(0x5265736f6c7669646f USING utf8mb4));
