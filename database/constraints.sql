-- SQL Server-specific safeguards appended to the versioned initial migration.
-- This file is a source template, not an independently executed migration.
-- No table reset, row removal or server-level permission changes are used.

CREATE UNIQUE INDEX [UX_Users_Email_NotNull] ON [dbo].[Users]([email]) WHERE [email] IS NOT NULL;
CREATE UNIQUE INDEX [UX_Users_Phone_NotNull] ON [dbo].[Users]([phone]) WHERE [phone] IS NOT NULL;
CREATE UNIQUE INDEX [UX_UserAddresses_OneDefault] ON [dbo].[UserAddresses]([userId]) WHERE [isDefault] = 1 AND [deletedAt] IS NULL;
CREATE UNIQUE INDEX [UX_RefreshTokens_ReplacedBy_NotNull] ON [dbo].[RefreshTokens]([replacedById]) WHERE [replacedById] IS NOT NULL;
CREATE UNIQUE INDEX [UX_MenuItemImages_OnePrimary] ON [dbo].[MenuItemImages]([menuItemId]) WHERE [isPrimary] = 1;
CREATE UNIQUE INDEX [UX_Payments_ProviderTransaction_NotNull] ON [dbo].[Payments]([method],[providerTransactionId]) WHERE [providerTransactionId] IS NOT NULL;
CREATE UNIQUE INDEX [UX_Reviews_Dish] ON [dbo].[Reviews]([customerId],[orderItemId]) WHERE [reviewType] = N'DISH' AND [orderItemId] IS NOT NULL;
CREATE UNIQUE INDEX [UX_Reviews_ServiceOrder] ON [dbo].[Reviews]([customerId],[orderId]) WHERE [reviewType] = N'SERVICE' AND [orderId] IS NOT NULL;
CREATE UNIQUE INDEX [UX_Reviews_ServiceReservation] ON [dbo].[Reviews]([customerId],[reservationId]) WHERE [reviewType] = N'SERVICE' AND [reservationId] IS NOT NULL;

ALTER TABLE [dbo].[Roles] ADD CONSTRAINT [CK_Roles_Code] CHECK ([code] COLLATE Latin1_General_100_BIN2 IN (N'CUSTOMER',N'STAFF',N'ADMIN'));
ALTER TABLE [dbo].[Users] ADD CONSTRAINT [CK_Users_Status] CHECK ([status] COLLATE Latin1_General_100_BIN2 IN (N'ACTIVE',N'SUSPENDED'));
ALTER TABLE [dbo].[Users] ADD CONSTRAINT [CK_Users_RoleCode] CHECK ([roleCode] COLLATE Latin1_General_100_BIN2 IN (N'CUSTOMER',N'STAFF',N'ADMIN'));
ALTER TABLE [dbo].[Users] ADD CONSTRAINT [CK_Users_Contact] CHECK ([email] IS NOT NULL OR [phone] IS NOT NULL);
ALTER TABLE [dbo].[Users] ADD CONSTRAINT [CK_Users_Email_Normalized] CHECK ([email] IS NULL OR (LEN([email]) > 0 AND [email] COLLATE Latin1_General_100_BIN2 = LOWER(LTRIM(RTRIM([email]))) COLLATE Latin1_General_100_BIN2));
ALTER TABLE [dbo].[Users] ADD CONSTRAINT [CK_Users_Phone_Normalized] CHECK ([phone] IS NULL OR (LEN([phone]) BETWEEN 8 AND 16 AND LEFT([phone],1) = N'+' AND SUBSTRING([phone],2,20) NOT LIKE N'%[^0-9]%'));
ALTER TABLE [dbo].[Users] ADD CONSTRAINT [CK_Users_Counters] CHECK ([failedLoginCount] >= 0 AND [version] > 0);
ALTER TABLE [dbo].[UserAddresses] ADD CONSTRAINT [CK_UserAddresses_Recipient] CHECK (LEN(LTRIM(RTRIM([recipientName]))) > 0 AND LEN(LTRIM(RTRIM([addressLine1]))) > 0 AND LEN(LTRIM(RTRIM([city]))) > 0);
ALTER TABLE [dbo].[RefreshTokens] ADD CONSTRAINT [CK_RefreshTokens_Expiry] CHECK ([expiresAt] > [createdAt]);
ALTER TABLE [dbo].[OTPVerifications] ADD CONSTRAINT [CK_OTPVerifications_Channel] CHECK ([channel] COLLATE Latin1_General_100_BIN2 IN (N'EMAIL',N'SMS'));
ALTER TABLE [dbo].[OTPVerifications] ADD CONSTRAINT [CK_OTPVerifications_Purpose] CHECK ([purpose] COLLATE Latin1_General_100_BIN2 IN (N'REGISTER',N'RESET_PASSWORD',N'LINK_CONTACT'));
ALTER TABLE [dbo].[OTPVerifications] ADD CONSTRAINT [CK_OTPVerifications_Attempts] CHECK ([maxAttempts] > 0 AND [attempts] >= 0 AND [attempts] <= [maxAttempts]);
ALTER TABLE [dbo].[OTPVerifications] ADD CONSTRAINT [CK_OTPVerifications_Expiry] CHECK ([expiresAt] > [createdAt]);
ALTER TABLE [dbo].[OAuthAccounts] ADD CONSTRAINT [CK_OAuthAccounts_Provider] CHECK ([provider] COLLATE Latin1_General_100_BIN2 = N'GOOGLE');
ALTER TABLE [dbo].[OAuthFlows] ADD CONSTRAINT [CK_OAuthFlows_Expiry] CHECK ([expiresAt] > [createdAt]);
ALTER TABLE [dbo].[OAuthFlows] ADD CONSTRAINT [CK_OAuthFlows_Envelope] CHECK (([encryptedPkceVerifier] IS NULL AND [nonce] IS NULL AND [authTag] IS NULL) OR ([encryptedPkceVerifier] IS NOT NULL AND [nonce] IS NOT NULL AND [authTag] IS NOT NULL));
ALTER TABLE [dbo].[PasswordResetGrants] ADD CONSTRAINT [CK_PasswordResetGrants_Expiry] CHECK ([expiresAt] > [createdAt]);
ALTER TABLE [dbo].[AuthAttempts] ADD CONSTRAINT [CK_AuthAttempts_Action] CHECK ([action] COLLATE Latin1_General_100_BIN2 IN (N'LOGIN',N'REGISTER',N'OTP_REQUEST',N'OTP_CONFIRM',N'RESET_PASSWORD',N'OAUTH'));

ALTER TABLE [dbo].[Categories] ADD CONSTRAINT [CK_Categories_Values] CHECK (LEN(LTRIM(RTRIM([name]))) > 0 AND LEN([slug]) > 0 AND [sortOrder] >= 0 AND [version] > 0);
ALTER TABLE [dbo].[MenuItems] ADD CONSTRAINT [CK_MenuItems_Price] CHECK ([price] >= 0);
ALTER TABLE [dbo].[MenuItems] ADD CONSTRAINT [CK_MenuItems_Cuisine] CHECK ([cuisineType] COLLATE Latin1_General_100_BIN2 IN (N'ASIAN',N'EUROPEAN',N'FUSION',N'OTHER'));
ALTER TABLE [dbo].[MenuItems] ADD CONSTRAINT [CK_MenuItems_Values] CHECK (LEN(LTRIM(RTRIM([name]))) > 0 AND LEN([slug]) > 0 AND [version] > 0 AND ([preparationMinutes] IS NULL OR [preparationMinutes] >= 0));
ALTER TABLE [dbo].[MenuItemImages] ADD CONSTRAINT [CK_MenuItemImages_Sort] CHECK ([sortOrder] >= 0 AND LEN([url]) > 0);
ALTER TABLE [dbo].[DiningAreas] ADD CONSTRAINT [CK_DiningAreas_Values] CHECK (LEN([code]) > 0 AND LEN(LTRIM(RTRIM([name]))) > 0 AND [sortOrder] >= 0 AND [version] > 0);
ALTER TABLE [dbo].[RestaurantTables] ADD CONSTRAINT [CK_RestaurantTables_Capacity] CHECK ([capacity] > 0 AND [minPartySize] > 0 AND [minPartySize] <= [capacity]);
ALTER TABLE [dbo].[RestaurantTables] ADD CONSTRAINT [CK_RestaurantTables_Status] CHECK ([status] COLLATE Latin1_General_100_BIN2 IN (N'ACTIVE',N'MAINTENANCE',N'INACTIVE'));
ALTER TABLE [dbo].[RestaurantTables] ADD CONSTRAINT [CK_RestaurantTables_Version] CHECK ([version] > 0);
ALTER TABLE [dbo].[RestaurantHours] ADD CONSTRAINT [CK_RestaurantHours_Day] CHECK ([dayOfWeek] BETWEEN 0 AND 6);
ALTER TABLE [dbo].[RestaurantHours] ADD CONSTRAINT [CK_RestaurantHours_Format] CHECK (LEN([opensAtLocal]) = 5 AND LEN([closesAtLocal]) = 5 AND [opensAtLocal] LIKE N'[0-2][0-9]:[0-5][0-9]' AND [closesAtLocal] LIKE N'[0-2][0-9]:[0-5][0-9]' AND [opensAtLocal] <= N'23:59' AND [closesAtLocal] <= N'23:59');
ALTER TABLE [dbo].[RestaurantHours] ADD CONSTRAINT [CK_RestaurantHours_Interval] CHECK ([isClosed] = 1 OR [closesNextDay] = 1 OR [closesAtLocal] > [opensAtLocal]);
ALTER TABLE [dbo].[RestaurantClosures] ADD CONSTRAINT [CK_RestaurantClosures_Interval] CHECK ([endsAt] > [startsAt]);

ALTER TABLE [dbo].[Reservations] ADD CONSTRAINT [CK_Reservations_Status] CHECK ([status] COLLATE Latin1_General_100_BIN2 IN (N'PENDING',N'CONFIRMED',N'SEATED',N'COMPLETED',N'CANCELLED',N'NO_SHOW'));
ALTER TABLE [dbo].[Reservations] ADD CONSTRAINT [CK_Reservations_Source] CHECK ([source] COLLATE Latin1_General_100_BIN2 IN (N'WEB',N'PHONE',N'WALK_IN'));
ALTER TABLE [dbo].[Reservations] ADD CONSTRAINT [CK_Reservations_Party] CHECK ([partySize] > 0 AND [version] > 0);
ALTER TABLE [dbo].[Reservations] ADD CONSTRAINT [CK_Reservations_Interval] CHECK ([endsAt] > [startsAt] AND [occupiedUntil] > [occupiedFrom] AND [occupiedFrom] <= [startsAt] AND [occupiedUntil] >= [endsAt]);
ALTER TABLE [dbo].[Reservations] ADD CONSTRAINT [CK_Reservations_Buffer] CHECK ([bufferBeforeMinutes] >= 0 AND [bufferAfterMinutes] >= 0 AND [occupiedFrom] = DATEADD(MINUTE,-[bufferBeforeMinutes],[startsAt]) AND [occupiedUntil] = DATEADD(MINUTE,[bufferAfterMinutes],[endsAt]));
ALTER TABLE [dbo].[Reservations] ADD CONSTRAINT [CK_Reservations_PendingHold] CHECK ([status] <> N'PENDING' OR [holdExpiresAt] IS NOT NULL);
ALTER TABLE [dbo].[ReservationTables] ADD CONSTRAINT [CK_ReservationTables_Interval] CHECK ([occupiedUntil] > [occupiedFrom]);
ALTER TABLE [dbo].[ReservationStatusHistories] ADD CONSTRAINT [CK_ReservationStatusHistories_From] CHECK ([fromStatus] IS NULL OR [fromStatus] COLLATE Latin1_General_100_BIN2 IN (N'PENDING',N'CONFIRMED',N'SEATED',N'COMPLETED',N'CANCELLED',N'NO_SHOW'));
ALTER TABLE [dbo].[ReservationStatusHistories] ADD CONSTRAINT [CK_ReservationStatusHistories_To] CHECK ([toStatus] COLLATE Latin1_General_100_BIN2 IN (N'PENDING',N'CONFIRMED',N'SEATED',N'COMPLETED',N'CANCELLED',N'NO_SHOW'));

ALTER TABLE [dbo].[Orders] ADD CONSTRAINT [CK_Orders_Type] CHECK ([type] COLLATE Latin1_General_100_BIN2 IN (N'DINE_IN',N'TAKEAWAY',N'DELIVERY'));
ALTER TABLE [dbo].[Orders] ADD CONSTRAINT [CK_Orders_Status] CHECK ([status] COLLATE Latin1_General_100_BIN2 IN (N'PENDING',N'CONFIRMED',N'PREPARING',N'READY',N'SERVED',N'OUT_FOR_DELIVERY',N'COMPLETED',N'CANCELLED'));
ALTER TABLE [dbo].[Orders] ADD CONSTRAINT [CK_Orders_Source] CHECK ([source] COLLATE Latin1_General_100_BIN2 IN (N'WEB',N'PHONE',N'WALK_IN'));
ALTER TABLE [dbo].[Orders] ADD CONSTRAINT [CK_Orders_Amounts] CHECK ([subtotal] >= 0 AND [discountAmount] >= 0 AND [discountAmount] <= [subtotal] AND [taxAmount] >= 0 AND [serviceFeeAmount] >= 0 AND [deliveryFeeAmount] >= 0 AND [totalAmount] >= 0);
ALTER TABLE [dbo].[Orders] ADD CONSTRAINT [CK_Orders_Total] CHECK ([totalAmount] = [subtotal] - [discountAmount] + [taxAmount] + [serviceFeeAmount] + [deliveryFeeAmount]);
ALTER TABLE [dbo].[Orders] ADD CONSTRAINT [CK_Orders_Currency] CHECK ([currency] COLLATE Latin1_General_100_BIN2 = N'VND');
ALTER TABLE [dbo].[Orders] ADD CONSTRAINT [CK_Orders_Fees] CHECK ([taxBasisPoints] BETWEEN 0 AND 10000 AND [serviceFeeBasisPoints] BETWEEN 0 AND 10000 AND [version] > 0);
ALTER TABLE [dbo].[Orders] ADD CONSTRAINT [CK_Orders_Fulfillment] CHECK (([type] <> N'DELIVERY' OR ([deliveryAddress] IS NOT NULL AND LEN(LTRIM(RTRIM([deliveryAddress]))) > 0)) AND ([type] <> N'DINE_IN' OR [tableId] IS NOT NULL));
ALTER TABLE [dbo].[OrderItems] ADD CONSTRAINT [CK_OrderItems_Quantity] CHECK ([quantity] > 0);
ALTER TABLE [dbo].[OrderItems] ADD CONSTRAINT [CK_OrderItems_Amounts] CHECK ([unitPrice] >= 0 AND [lineSubtotal] >= 0 AND [lineDiscount] >= 0 AND [lineDiscount] <= [lineSubtotal] AND [lineTax] >= 0 AND [lineTotal] >= 0);
ALTER TABLE [dbo].[OrderItems] ADD CONSTRAINT [CK_OrderItems_Snapshot] CHECK (LEN(LTRIM(RTRIM([itemNameSnapshot]))) > 0 AND [lineSubtotal] = [unitPrice] * [quantity] AND [lineTotal] = [lineSubtotal] - [lineDiscount] + [lineTax]);
ALTER TABLE [dbo].[OrderStatusHistories] ADD CONSTRAINT [CK_OrderStatusHistories_From] CHECK ([fromStatus] IS NULL OR [fromStatus] COLLATE Latin1_General_100_BIN2 IN (N'PENDING',N'CONFIRMED',N'PREPARING',N'READY',N'SERVED',N'OUT_FOR_DELIVERY',N'COMPLETED',N'CANCELLED'));
ALTER TABLE [dbo].[OrderStatusHistories] ADD CONSTRAINT [CK_OrderStatusHistories_To] CHECK ([toStatus] COLLATE Latin1_General_100_BIN2 IN (N'PENDING',N'CONFIRMED',N'PREPARING',N'READY',N'SERVED',N'OUT_FOR_DELIVERY',N'COMPLETED',N'CANCELLED'));

ALTER TABLE [dbo].[Payments] ADD CONSTRAINT [CK_Payments_Amount] CHECK ([amount] >= 0 AND [version] > 0);
ALTER TABLE [dbo].[Payments] ADD CONSTRAINT [CK_Payments_Currency] CHECK ([currency] COLLATE Latin1_General_100_BIN2 = N'VND');
ALTER TABLE [dbo].[Payments] ADD CONSTRAINT [CK_Payments_Method] CHECK ([method] COLLATE Latin1_General_100_BIN2 IN (N'CASH',N'POS',N'BANK_TRANSFER',N'VNPAY',N'MOMO'));
ALTER TABLE [dbo].[Payments] ADD CONSTRAINT [CK_Payments_Status] CHECK ([status] COLLATE Latin1_General_100_BIN2 IN (N'PENDING',N'PROCESSING',N'SUCCEEDED',N'FAILED',N'CANCELLED',N'REFUNDED'));
ALTER TABLE [dbo].[Payments] ADD CONSTRAINT [CK_Payments_PaidAt] CHECK ([status] NOT IN (N'SUCCEEDED',N'REFUNDED') OR [paidAt] IS NOT NULL);
ALTER TABLE [dbo].[PaymentEvents] ADD CONSTRAINT [CK_PaymentEvents_Provider] CHECK ([provider] COLLATE Latin1_General_100_BIN2 IN (N'CASH',N'POS',N'BANK_TRANSFER',N'VNPAY',N'MOMO'));
ALTER TABLE [dbo].[PaymentEvents] ADD CONSTRAINT [CK_PaymentEvents_Verification] CHECK ([verificationStatus] COLLATE Latin1_General_100_BIN2 IN (N'RECEIVED',N'VALID',N'INVALID',N'PROCESSED',N'IGNORED'));
ALTER TABLE [dbo].[PaymentEvents] ADD CONSTRAINT [CK_PaymentEvents_Json] CHECK ([safePayload] IS NULL OR ISJSON([safePayload]) = 1);

ALTER TABLE [dbo].[Promotions] ADD CONSTRAINT [CK_Promotions_Type] CHECK ([discountType] COLLATE Latin1_General_100_BIN2 IN (N'FIXED',N'PERCENT'));
ALTER TABLE [dbo].[Promotions] ADD CONSTRAINT [CK_Promotions_Discount] CHECK ([discountValue] >= 0 AND ([discountType] <> N'PERCENT' OR [discountValue] <= 10000) AND ([maxDiscountAmount] IS NULL OR [maxDiscountAmount] >= 0) AND [minimumOrderAmount] >= 0);
ALTER TABLE [dbo].[Promotions] ADD CONSTRAINT [CK_Promotions_Interval] CHECK ([endsAt] > [startsAt]);
ALTER TABLE [dbo].[Promotions] ADD CONSTRAINT [CK_Promotions_Quota] CHECK ([reservedCount] >= 0 AND [redeemedCount] >= 0 AND ([totalUsageLimit] IS NULL OR ([totalUsageLimit] >= 0 AND CAST([reservedCount] AS bigint) + CAST([redeemedCount] AS bigint) <= [totalUsageLimit])) AND ([perCustomerLimit] IS NULL OR [perCustomerLimit] > 0) AND [version] > 0);
ALTER TABLE [dbo].[PromotionRedemptions] ADD CONSTRAINT [CK_PromotionRedemptions_State] CHECK ([state] COLLATE Latin1_General_100_BIN2 IN (N'RESERVED',N'REDEEMED',N'RELEASED'));
ALTER TABLE [dbo].[PromotionRedemptions] ADD CONSTRAINT [CK_PromotionRedemptions_Amount] CHECK ([discountSnapshot] >= 0);
ALTER TABLE [dbo].[PromotionRedemptions] ADD CONSTRAINT [CK_PromotionRedemptions_Dates] CHECK (([expiresAt] IS NULL OR [expiresAt] > [reservedAt]) AND ([state] <> N'REDEEMED' OR [redeemedAt] IS NOT NULL) AND ([state] <> N'RELEASED' OR [releasedAt] IS NOT NULL));

ALTER TABLE [dbo].[Reviews] ADD CONSTRAINT [CK_Reviews_Rating] CHECK ([rating] BETWEEN 1 AND 5 AND [version] > 0);
ALTER TABLE [dbo].[Reviews] ADD CONSTRAINT [CK_Reviews_Type] CHECK ([reviewType] COLLATE Latin1_General_100_BIN2 IN (N'DISH',N'SERVICE'));
ALTER TABLE [dbo].[Reviews] ADD CONSTRAINT [CK_Reviews_Moderation] CHECK ([moderationStatus] COLLATE Latin1_General_100_BIN2 IN (N'PUBLISHED',N'HIDDEN'));
ALTER TABLE [dbo].[Reviews] ADD CONSTRAINT [CK_Reviews_Target] CHECK (([orderId] IS NOT NULL OR [reservationId] IS NOT NULL) AND (([reviewType] = N'DISH' AND [orderId] IS NOT NULL AND [orderItemId] IS NOT NULL AND [menuItemId] IS NOT NULL) OR ([reviewType] = N'SERVICE' AND [orderItemId] IS NULL AND [menuItemId] IS NULL)));
ALTER TABLE [dbo].[Notifications] ADD CONSTRAINT [CK_Notifications_Type] CHECK ([type] COLLATE Latin1_General_100_BIN2 IN (N'SYSTEM',N'RESERVATION',N'ORDER',N'PAYMENT',N'AUTH'));
ALTER TABLE [dbo].[AuditLogs] ADD CONSTRAINT [CK_AuditLogs_BeforeJson] CHECK ([beforeJson] IS NULL OR ISJSON([beforeJson]) = 1);
ALTER TABLE [dbo].[AuditLogs] ADD CONSTRAINT [CK_AuditLogs_AfterJson] CHECK ([afterJson] IS NULL OR ISJSON([afterJson]) = 1);
ALTER TABLE [dbo].[RestaurantSettings] ADD CONSTRAINT [CK_RestaurantSettings_Json] CHECK (ISJSON([value]) = 1);
ALTER TABLE [dbo].[UploadAssets] ADD CONSTRAINT [CK_UploadAssets_Status] CHECK ([status] COLLATE Latin1_General_100_BIN2 IN (N'QUARANTINED',N'READY',N'REJECTED'));
ALTER TABLE [dbo].[UploadAssets] ADD CONSTRAINT [CK_UploadAssets_Size] CHECK ([byteSize] > 0 AND ([width] IS NULL OR [width] > 0) AND ([height] IS NULL OR [height] > 0));
ALTER TABLE [dbo].[Refunds] ADD CONSTRAINT [CK_Refunds_Status] CHECK ([status] COLLATE Latin1_General_100_BIN2 IN (N'REQUESTED',N'PROCESSING',N'SUCCEEDED',N'FAILED'));
ALTER TABLE [dbo].[Refunds] ADD CONSTRAINT [CK_Refunds_Amount] CHECK ([amount] >= 0);
ALTER TABLE [dbo].[Refunds] ADD CONSTRAINT [CK_Refunds_Verified] CHECK ([status] <> N'SUCCEEDED' OR [verifiedAt] IS NOT NULL);
ALTER TABLE [dbo].[IdempotencyRecords] ADD CONSTRAINT [CK_IdempotencyRecords_Status] CHECK ([status] COLLATE Latin1_General_100_BIN2 IN (N'PROCESSING',N'COMPLETED',N'FAILED'));
ALTER TABLE [dbo].[IdempotencyRecords] ADD CONSTRAINT [CK_IdempotencyRecords_Key] CHECK (LEN([actorKey]) > 0 AND LEN([scope]) > 0 AND LEN([key]) > 0);
ALTER TABLE [dbo].[IdempotencyRecords] ADD CONSTRAINT [CK_IdempotencyRecords_Response] CHECK ([responseStatus] IS NULL OR [responseStatus] BETWEEN 100 AND 599);
ALTER TABLE [dbo].[IdempotencyRecords] ADD CONSTRAINT [CK_IdempotencyRecords_Json] CHECK ([responseBody] IS NULL OR ISJSON([responseBody]) = 1);
ALTER TABLE [dbo].[OutboxEvents] ADD CONSTRAINT [CK_OutboxEvents_Json] CHECK ([payload] IS NULL OR ISJSON([payload]) = 1);
ALTER TABLE [dbo].[OutboxEvents] ADD CONSTRAINT [CK_OutboxEvents_Attempts] CHECK ([attempts] >= 0);
ALTER TABLE [dbo].[OutboxEvents] ADD CONSTRAINT [CK_OutboxEvents_Envelope] CHECK (([encryptedPayload] IS NULL AND [nonce] IS NULL AND [authTag] IS NULL) OR ([encryptedPayload] IS NOT NULL AND [encryptionKeyId] IS NOT NULL AND [nonce] IS NOT NULL AND [authTag] IS NOT NULL AND [payloadExpiresAt] IS NOT NULL));

-- This foundation does not exclude overlapping intervals by itself. The booking
-- service must lock all affected area/local-date resources with sp_getapplock
-- in SERIALIZABLE transactions, then recheck every allocated table's interval.
-- Allocation intervals/area/capacity and review ownership also need transaction
-- checks across related rows. Promotion per-customer quotas require locked reads.

-- Historical/financial rows are retained even if a row has no referencing child.
-- Corrections use status/history/refund workflows, never hard removal.
EXEC(N'CREATE TRIGGER [dbo].[TR_Orders_BlockDelete] ON [dbo].[Orders] INSTEAD OF DELETE AS BEGIN SET NOCOUNT ON; THROW 51001, N''Historical rows cannot be deleted.'', 1; END;');
EXEC(N'CREATE TRIGGER [dbo].[TR_OrderItems_BlockDelete] ON [dbo].[OrderItems] INSTEAD OF DELETE AS BEGIN SET NOCOUNT ON; THROW 51001, N''Historical rows cannot be deleted.'', 1; END;');
EXEC(N'CREATE TRIGGER [dbo].[TR_Payments_BlockDelete] ON [dbo].[Payments] INSTEAD OF DELETE AS BEGIN SET NOCOUNT ON; THROW 51001, N''Historical rows cannot be deleted.'', 1; END;');
EXEC(N'CREATE TRIGGER [dbo].[TR_PaymentEvents_BlockDelete] ON [dbo].[PaymentEvents] INSTEAD OF DELETE AS BEGIN SET NOCOUNT ON; THROW 51001, N''Historical rows cannot be deleted.'', 1; END;');
EXEC(N'CREATE TRIGGER [dbo].[TR_Refunds_BlockDelete] ON [dbo].[Refunds] INSTEAD OF DELETE AS BEGIN SET NOCOUNT ON; THROW 51001, N''Historical rows cannot be deleted.'', 1; END;');
EXEC(N'CREATE TRIGGER [dbo].[TR_OrderStatusHistories_BlockDelete] ON [dbo].[OrderStatusHistories] INSTEAD OF DELETE AS BEGIN SET NOCOUNT ON; THROW 51001, N''Historical rows cannot be deleted.'', 1; END;');
EXEC(N'CREATE TRIGGER [dbo].[TR_ReservationStatusHistories_BlockDelete] ON [dbo].[ReservationStatusHistories] INSTEAD OF DELETE AS BEGIN SET NOCOUNT ON; THROW 51001, N''Historical rows cannot be deleted.'', 1; END;');
EXEC(N'CREATE TRIGGER [dbo].[TR_AuditLogs_BlockDelete] ON [dbo].[AuditLogs] INSTEAD OF DELETE AS BEGIN SET NOCOUNT ON; THROW 51001, N''Historical rows cannot be deleted.'', 1; END;');
EXEC(N'CREATE TRIGGER [dbo].[TR_PromotionRedemptions_BlockDelete] ON [dbo].[PromotionRedemptions] INSTEAD OF DELETE AS BEGIN SET NOCOUNT ON; THROW 51001, N''Historical rows cannot be deleted.'', 1; END;');
