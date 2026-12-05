BEGIN TRY

BEGIN TRAN;

-- CreateSchema
IF NOT EXISTS (SELECT * FROM sys.schemas WHERE name = N'dbo') EXEC sp_executesql N'CREATE SCHEMA [dbo];';

-- CreateTable
CREATE TABLE [dbo].[Roles] (
    [code] NVARCHAR(20) NOT NULL,
    [name] NVARCHAR(60) NOT NULL,
    [description] NVARCHAR(500),
    [isSystem] BIT NOT NULL CONSTRAINT [Roles_isSystem_df] DEFAULT 1,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Roles_createdAt_df] DEFAULT SYSUTCDATETIME(),
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [Roles_pkey] PRIMARY KEY CLUSTERED ([code])
);

-- CreateTable
CREATE TABLE [dbo].[Users] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [roleCode] NVARCHAR(20) NOT NULL CONSTRAINT [Users_roleCode_df] DEFAULT 'CUSTOMER',
    [fullName] NVARCHAR(150) NOT NULL,
    [email] NVARCHAR(320),
    [phone] NVARCHAR(20),
    [passwordHash] NVARCHAR(255),
    [status] NVARCHAR(20) NOT NULL CONSTRAINT [Users_status_df] DEFAULT 'ACTIVE',
    [emailVerifiedAt] DATETIME2,
    [phoneVerifiedAt] DATETIME2,
    [failedLoginCount] INT NOT NULL CONSTRAINT [Users_failedLoginCount_df] DEFAULT 0,
    [lockedUntil] DATETIME2,
    [isDemo] BIT NOT NULL CONSTRAINT [Users_isDemo_df] DEFAULT 0,
    [version] INT NOT NULL CONSTRAINT [Users_version_df] DEFAULT 1,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Users_createdAt_df] DEFAULT SYSUTCDATETIME(),
    [updatedAt] DATETIME2 NOT NULL,
    [deletedAt] DATETIME2,
    CONSTRAINT [Users_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[UserAddresses] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [userId] UNIQUEIDENTIFIER NOT NULL,
    [label] NVARCHAR(80),
    [recipientName] NVARCHAR(150) NOT NULL,
    [phone] NVARCHAR(20) NOT NULL,
    [addressLine1] NVARCHAR(300) NOT NULL,
    [addressLine2] NVARCHAR(300),
    [ward] NVARCHAR(100),
    [district] NVARCHAR(100),
    [city] NVARCHAR(100) NOT NULL,
    [countryCode] NVARCHAR(2) NOT NULL CONSTRAINT [UserAddresses_countryCode_df] DEFAULT 'VN',
    [isDefault] BIT NOT NULL CONSTRAINT [UserAddresses_isDefault_df] DEFAULT 0,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [UserAddresses_createdAt_df] DEFAULT SYSUTCDATETIME(),
    [updatedAt] DATETIME2 NOT NULL,
    [deletedAt] DATETIME2,
    CONSTRAINT [UserAddresses_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[RefreshTokens] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [userId] UNIQUEIDENTIFIER NOT NULL,
    [familyId] UNIQUEIDENTIFIER NOT NULL,
    [tokenHash] NVARCHAR(128) NOT NULL,
    [expiresAt] DATETIME2 NOT NULL,
    [revokedAt] DATETIME2,
    [replacedById] UNIQUEIDENTIFIER,
    [lastUsedAt] DATETIME2,
    [userAgentHash] NVARCHAR(128),
    [ipHash] NVARCHAR(128),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [RefreshTokens_createdAt_df] DEFAULT SYSUTCDATETIME(),
    CONSTRAINT [RefreshTokens_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [RefreshTokens_tokenHash_key] UNIQUE NONCLUSTERED ([tokenHash])
);

-- CreateTable
CREATE TABLE [dbo].[OTPVerifications] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [userId] UNIQUEIDENTIFIER,
    [channel] NVARCHAR(10) NOT NULL,
    [purpose] NVARCHAR(30) NOT NULL,
    [destinationNormalized] NVARCHAR(320) NOT NULL,
    [codeHmac] NVARCHAR(128) NOT NULL,
    [expiresAt] DATETIME2 NOT NULL,
    [attempts] INT NOT NULL CONSTRAINT [OTPVerifications_attempts_df] DEFAULT 0,
    [maxAttempts] INT NOT NULL CONSTRAINT [OTPVerifications_maxAttempts_df] DEFAULT 5,
    [consumedAt] DATETIME2,
    [resendAfter] DATETIME2 NOT NULL,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [OTPVerifications_createdAt_df] DEFAULT SYSUTCDATETIME(),
    CONSTRAINT [OTPVerifications_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[OAuthAccounts] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [userId] UNIQUEIDENTIFIER NOT NULL,
    [provider] NVARCHAR(20) NOT NULL,
    [providerSubject] NVARCHAR(200) NOT NULL,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [OAuthAccounts_createdAt_df] DEFAULT SYSUTCDATETIME(),
    CONSTRAINT [OAuthAccounts_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [OAuthAccounts_provider_providerSubject_key] UNIQUE NONCLUSTERED ([provider],[providerSubject])
);

-- CreateTable
CREATE TABLE [dbo].[OAuthFlows] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [stateHash] NVARCHAR(128) NOT NULL,
    [nonceHash] NVARCHAR(128) NOT NULL,
    [browserBindingHash] NVARCHAR(128) NOT NULL,
    [encryptedPkceVerifier] VARBINARY(max),
    [encryptionKeyId] NVARCHAR(80) NOT NULL,
    [nonce] VARBINARY(32),
    [authTag] VARBINARY(32),
    [expiresAt] DATETIME2 NOT NULL,
    [consumedAt] DATETIME2,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [OAuthFlows_createdAt_df] DEFAULT SYSUTCDATETIME(),
    CONSTRAINT [OAuthFlows_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [OAuthFlows_stateHash_key] UNIQUE NONCLUSTERED ([stateHash])
);

-- CreateTable
CREATE TABLE [dbo].[PasswordResetGrants] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [userId] UNIQUEIDENTIFIER NOT NULL,
    [tokenHash] NVARCHAR(128) NOT NULL,
    [expiresAt] DATETIME2 NOT NULL,
    [consumedAt] DATETIME2,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [PasswordResetGrants_createdAt_df] DEFAULT SYSUTCDATETIME(),
    CONSTRAINT [PasswordResetGrants_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [PasswordResetGrants_tokenHash_key] UNIQUE NONCLUSTERED ([tokenHash])
);

-- CreateTable
CREATE TABLE [dbo].[AuthAttempts] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [userId] UNIQUEIDENTIFIER,
    [identifierHash] NVARCHAR(128) NOT NULL,
    [ipHash] NVARCHAR(128) NOT NULL,
    [action] NVARCHAR(30) NOT NULL,
    [succeeded] BIT NOT NULL,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [AuthAttempts_createdAt_df] DEFAULT SYSUTCDATETIME(),
    CONSTRAINT [AuthAttempts_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[Categories] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [slug] NVARCHAR(120) NOT NULL,
    [name] NVARCHAR(150) NOT NULL,
    [description] NVARCHAR(1000),
    [sortOrder] INT NOT NULL CONSTRAINT [Categories_sortOrder_df] DEFAULT 0,
    [isActive] BIT NOT NULL CONSTRAINT [Categories_isActive_df] DEFAULT 1,
    [isDemo] BIT NOT NULL CONSTRAINT [Categories_isDemo_df] DEFAULT 0,
    [version] INT NOT NULL CONSTRAINT [Categories_version_df] DEFAULT 1,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Categories_createdAt_df] DEFAULT SYSUTCDATETIME(),
    [updatedAt] DATETIME2 NOT NULL,
    [deletedAt] DATETIME2,
    CONSTRAINT [Categories_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [Categories_slug_key] UNIQUE NONCLUSTERED ([slug])
);

-- CreateTable
CREATE TABLE [dbo].[MenuItems] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [categoryId] UNIQUEIDENTIFIER NOT NULL,
    [slug] NVARCHAR(150) NOT NULL,
    [name] NVARCHAR(200) NOT NULL,
    [description] NVARCHAR(2000) NOT NULL,
    [ingredients] NVARCHAR(2000),
    [allergens] NVARCHAR(1000),
    [cuisineType] NVARCHAR(20) NOT NULL,
    [price] DECIMAL(18,0) NOT NULL,
    [imageUrl] NVARCHAR(2048),
    [isAvailable] BIT NOT NULL CONSTRAINT [MenuItems_isAvailable_df] DEFAULT 1,
    [isFeatured] BIT NOT NULL CONSTRAINT [MenuItems_isFeatured_df] DEFAULT 0,
    [isDemo] BIT NOT NULL CONSTRAINT [MenuItems_isDemo_df] DEFAULT 0,
    [preparationMinutes] INT,
    [version] INT NOT NULL CONSTRAINT [MenuItems_version_df] DEFAULT 1,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [MenuItems_createdAt_df] DEFAULT SYSUTCDATETIME(),
    [updatedAt] DATETIME2 NOT NULL,
    [deletedAt] DATETIME2,
    CONSTRAINT [MenuItems_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [MenuItems_slug_key] UNIQUE NONCLUSTERED ([slug])
);

-- CreateTable
CREATE TABLE [dbo].[MenuItemImages] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [menuItemId] UNIQUEIDENTIFIER NOT NULL,
    [url] NVARCHAR(2048) NOT NULL,
    [altText] NVARCHAR(300),
    [sortOrder] INT NOT NULL CONSTRAINT [MenuItemImages_sortOrder_df] DEFAULT 0,
    [isPrimary] BIT NOT NULL CONSTRAINT [MenuItemImages_isPrimary_df] DEFAULT 0,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [MenuItemImages_createdAt_df] DEFAULT SYSUTCDATETIME(),
    CONSTRAINT [MenuItemImages_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [MenuItemImages_menuItemId_sortOrder_key] UNIQUE NONCLUSTERED ([menuItemId],[sortOrder])
);

-- CreateTable
CREATE TABLE [dbo].[DiningAreas] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [code] NVARCHAR(30) NOT NULL,
    [name] NVARCHAR(150) NOT NULL,
    [description] NVARCHAR(1000),
    [isActive] BIT NOT NULL CONSTRAINT [DiningAreas_isActive_df] DEFAULT 1,
    [sortOrder] INT NOT NULL CONSTRAINT [DiningAreas_sortOrder_df] DEFAULT 0,
    [isDemo] BIT NOT NULL CONSTRAINT [DiningAreas_isDemo_df] DEFAULT 0,
    [version] INT NOT NULL CONSTRAINT [DiningAreas_version_df] DEFAULT 1,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [DiningAreas_createdAt_df] DEFAULT SYSUTCDATETIME(),
    [updatedAt] DATETIME2 NOT NULL,
    [deletedAt] DATETIME2,
    CONSTRAINT [DiningAreas_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [DiningAreas_code_key] UNIQUE NONCLUSTERED ([code])
);

-- CreateTable
CREATE TABLE [dbo].[RestaurantTables] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [areaId] UNIQUEIDENTIFIER NOT NULL,
    [code] NVARCHAR(30) NOT NULL,
    [capacity] INT NOT NULL,
    [minPartySize] INT NOT NULL CONSTRAINT [RestaurantTables_minPartySize_df] DEFAULT 1,
    [status] NVARCHAR(20) NOT NULL CONSTRAINT [RestaurantTables_status_df] DEFAULT 'ACTIVE',
    [isDemo] BIT NOT NULL CONSTRAINT [RestaurantTables_isDemo_df] DEFAULT 0,
    [version] INT NOT NULL CONSTRAINT [RestaurantTables_version_df] DEFAULT 1,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [RestaurantTables_createdAt_df] DEFAULT SYSUTCDATETIME(),
    [updatedAt] DATETIME2 NOT NULL,
    [deletedAt] DATETIME2,
    CONSTRAINT [RestaurantTables_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [RestaurantTables_code_key] UNIQUE NONCLUSTERED ([code])
);

-- CreateTable
CREATE TABLE [dbo].[RestaurantHours] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [dayOfWeek] INT NOT NULL,
    [opensAtLocal] NVARCHAR(5) NOT NULL,
    [closesAtLocal] NVARCHAR(5) NOT NULL,
    [closesNextDay] BIT NOT NULL CONSTRAINT [RestaurantHours_closesNextDay_df] DEFAULT 0,
    [isClosed] BIT NOT NULL CONSTRAINT [RestaurantHours_isClosed_df] DEFAULT 0,
    [isDemo] BIT NOT NULL CONSTRAINT [RestaurantHours_isDemo_df] DEFAULT 0,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [RestaurantHours_createdAt_df] DEFAULT SYSUTCDATETIME(),
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [RestaurantHours_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [RestaurantHours_dayOfWeek_key] UNIQUE NONCLUSTERED ([dayOfWeek])
);

-- CreateTable
CREATE TABLE [dbo].[RestaurantClosures] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [areaId] UNIQUEIDENTIFIER,
    [startsAt] DATETIME2 NOT NULL,
    [endsAt] DATETIME2 NOT NULL,
    [reason] NVARCHAR(500) NOT NULL,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [RestaurantClosures_createdAt_df] DEFAULT SYSUTCDATETIME(),
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [RestaurantClosures_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[Reservations] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [code] NVARCHAR(40) NOT NULL,
    [customerId] UNIQUEIDENTIFIER,
    [createdById] UNIQUEIDENTIFIER NOT NULL,
    [areaId] UNIQUEIDENTIFIER NOT NULL,
    [source] NVARCHAR(20) NOT NULL CONSTRAINT [Reservations_source_df] DEFAULT 'WEB',
    [startsAt] DATETIME2 NOT NULL,
    [endsAt] DATETIME2 NOT NULL,
    [occupiedFrom] DATETIME2 NOT NULL,
    [occupiedUntil] DATETIME2 NOT NULL,
    [bufferBeforeMinutes] INT NOT NULL CONSTRAINT [Reservations_bufferBeforeMinutes_df] DEFAULT 0,
    [bufferAfterMinutes] INT NOT NULL CONSTRAINT [Reservations_bufferAfterMinutes_df] DEFAULT 0,
    [partySize] INT NOT NULL,
    [status] NVARCHAR(20) NOT NULL CONSTRAINT [Reservations_status_df] DEFAULT 'PENDING',
    [holdExpiresAt] DATETIME2,
    [contactName] NVARCHAR(150) NOT NULL,
    [contactPhone] NVARCHAR(20) NOT NULL,
    [note] NVARCHAR(2000),
    [cancellationReason] NVARCHAR(500),
    [version] INT NOT NULL CONSTRAINT [Reservations_version_df] DEFAULT 1,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Reservations_createdAt_df] DEFAULT SYSUTCDATETIME(),
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [Reservations_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [Reservations_code_key] UNIQUE NONCLUSTERED ([code])
);

-- CreateTable
CREATE TABLE [dbo].[ReservationTables] (
    [reservationId] UNIQUEIDENTIFIER NOT NULL,
    [tableId] UNIQUEIDENTIFIER NOT NULL,
    [occupiedFrom] DATETIME2 NOT NULL,
    [occupiedUntil] DATETIME2 NOT NULL,
    [allocatedAt] DATETIME2 NOT NULL CONSTRAINT [ReservationTables_allocatedAt_df] DEFAULT SYSUTCDATETIME(),
    CONSTRAINT [ReservationTables_pkey] PRIMARY KEY CLUSTERED ([reservationId],[tableId])
);

-- CreateTable
CREATE TABLE [dbo].[ReservationStatusHistories] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [reservationId] UNIQUEIDENTIFIER NOT NULL,
    [actorId] UNIQUEIDENTIFIER,
    [fromStatus] NVARCHAR(20),
    [toStatus] NVARCHAR(20) NOT NULL,
    [reason] NVARCHAR(500),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [ReservationStatusHistories_createdAt_df] DEFAULT SYSUTCDATETIME(),
    CONSTRAINT [ReservationStatusHistories_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[Orders] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [code] NVARCHAR(40) NOT NULL,
    [customerId] UNIQUEIDENTIFIER,
    [createdById] UNIQUEIDENTIFIER NOT NULL,
    [reservationId] UNIQUEIDENTIFIER,
    [tableId] UNIQUEIDENTIFIER,
    [source] NVARCHAR(20) NOT NULL CONSTRAINT [Orders_source_df] DEFAULT 'WEB',
    [type] NVARCHAR(20) NOT NULL,
    [status] NVARCHAR(25) NOT NULL CONSTRAINT [Orders_status_df] DEFAULT 'PENDING',
    [contactName] NVARCHAR(150) NOT NULL,
    [contactPhone] NVARCHAR(20) NOT NULL,
    [deliveryAddress] NVARCHAR(1000),
    [deliveryNote] NVARCHAR(1000),
    [requestedReadyAt] DATETIME2,
    [subtotal] DECIMAL(18,0) NOT NULL,
    [discountAmount] DECIMAL(18,0) NOT NULL CONSTRAINT [Orders_discountAmount_df] DEFAULT 0,
    [taxAmount] DECIMAL(18,0) NOT NULL CONSTRAINT [Orders_taxAmount_df] DEFAULT 0,
    [serviceFeeAmount] DECIMAL(18,0) NOT NULL CONSTRAINT [Orders_serviceFeeAmount_df] DEFAULT 0,
    [deliveryFeeAmount] DECIMAL(18,0) NOT NULL CONSTRAINT [Orders_deliveryFeeAmount_df] DEFAULT 0,
    [totalAmount] DECIMAL(18,0) NOT NULL,
    [currency] NVARCHAR(3) NOT NULL CONSTRAINT [Orders_currency_df] DEFAULT 'VND',
    [taxBasisPoints] INT NOT NULL CONSTRAINT [Orders_taxBasisPoints_df] DEFAULT 0,
    [serviceFeeBasisPoints] INT NOT NULL CONSTRAINT [Orders_serviceFeeBasisPoints_df] DEFAULT 0,
    [version] INT NOT NULL CONSTRAINT [Orders_version_df] DEFAULT 1,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Orders_createdAt_df] DEFAULT SYSUTCDATETIME(),
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [Orders_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [Orders_code_key] UNIQUE NONCLUSTERED ([code])
);

-- CreateTable
CREATE TABLE [dbo].[OrderItems] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [orderId] UNIQUEIDENTIFIER NOT NULL,
    [menuItemId] UNIQUEIDENTIFIER NOT NULL,
    [itemNameSnapshot] NVARCHAR(200) NOT NULL,
    [unitPrice] DECIMAL(18,0) NOT NULL,
    [quantity] INT NOT NULL,
    [lineSubtotal] DECIMAL(18,0) NOT NULL,
    [lineDiscount] DECIMAL(18,0) NOT NULL CONSTRAINT [OrderItems_lineDiscount_df] DEFAULT 0,
    [lineTax] DECIMAL(18,0) NOT NULL CONSTRAINT [OrderItems_lineTax_df] DEFAULT 0,
    [lineTotal] DECIMAL(18,0) NOT NULL,
    [note] NVARCHAR(1000),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [OrderItems_createdAt_df] DEFAULT SYSUTCDATETIME(),
    CONSTRAINT [OrderItems_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[OrderStatusHistories] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [orderId] UNIQUEIDENTIFIER NOT NULL,
    [actorId] UNIQUEIDENTIFIER,
    [fromStatus] NVARCHAR(25),
    [toStatus] NVARCHAR(25) NOT NULL,
    [reason] NVARCHAR(500),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [OrderStatusHistories_createdAt_df] DEFAULT SYSUTCDATETIME(),
    CONSTRAINT [OrderStatusHistories_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[Payments] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [orderId] UNIQUEIDENTIFIER NOT NULL,
    [method] NVARCHAR(20) NOT NULL,
    [status] NVARCHAR(20) NOT NULL CONSTRAINT [Payments_status_df] DEFAULT 'PENDING',
    [amount] DECIMAL(18,0) NOT NULL,
    [currency] NVARCHAR(3) NOT NULL CONSTRAINT [Payments_currency_df] DEFAULT 'VND',
    [merchantReference] NVARCHAR(100) NOT NULL,
    [providerTransactionId] NVARCHAR(150),
    [providerRequestId] NVARCHAR(150),
    [paidAt] DATETIME2,
    [failureCode] NVARCHAR(80),
    [version] INT NOT NULL CONSTRAINT [Payments_version_df] DEFAULT 1,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Payments_createdAt_df] DEFAULT SYSUTCDATETIME(),
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [Payments_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [Payments_merchantReference_key] UNIQUE NONCLUSTERED ([merchantReference])
);

-- CreateTable
CREATE TABLE [dbo].[PaymentEvents] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [paymentId] UNIQUEIDENTIFIER,
    [provider] NVARCHAR(20) NOT NULL,
    [externalEventKey] NVARCHAR(150) NOT NULL,
    [payloadHash] NVARCHAR(128) NOT NULL,
    [safePayload] NVARCHAR(max),
    [verificationStatus] NVARCHAR(20) NOT NULL,
    [receivedAt] DATETIME2 NOT NULL CONSTRAINT [PaymentEvents_receivedAt_df] DEFAULT SYSUTCDATETIME(),
    [processedAt] DATETIME2,
    [resultCode] NVARCHAR(80),
    CONSTRAINT [PaymentEvents_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [PaymentEvents_provider_externalEventKey_key] UNIQUE NONCLUSTERED ([provider],[externalEventKey])
);

-- CreateTable
CREATE TABLE [dbo].[Promotions] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [code] NVARCHAR(50) NOT NULL,
    [name] NVARCHAR(150) NOT NULL,
    [description] NVARCHAR(1000),
    [discountType] NVARCHAR(10) NOT NULL,
    [discountValue] DECIMAL(18,0) NOT NULL,
    [maxDiscountAmount] DECIMAL(18,0),
    [minimumOrderAmount] DECIMAL(18,0) NOT NULL CONSTRAINT [Promotions_minimumOrderAmount_df] DEFAULT 0,
    [startsAt] DATETIME2 NOT NULL,
    [endsAt] DATETIME2 NOT NULL,
    [totalUsageLimit] INT,
    [perCustomerLimit] INT,
    [reservedCount] INT NOT NULL CONSTRAINT [Promotions_reservedCount_df] DEFAULT 0,
    [redeemedCount] INT NOT NULL CONSTRAINT [Promotions_redeemedCount_df] DEFAULT 0,
    [isActive] BIT NOT NULL CONSTRAINT [Promotions_isActive_df] DEFAULT 1,
    [version] INT NOT NULL CONSTRAINT [Promotions_version_df] DEFAULT 1,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Promotions_createdAt_df] DEFAULT SYSUTCDATETIME(),
    [updatedAt] DATETIME2 NOT NULL,
    [deletedAt] DATETIME2,
    CONSTRAINT [Promotions_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [Promotions_code_key] UNIQUE NONCLUSTERED ([code])
);

-- CreateTable
CREATE TABLE [dbo].[PromotionCategories] (
    [promotionId] UNIQUEIDENTIFIER NOT NULL,
    [categoryId] UNIQUEIDENTIFIER NOT NULL,
    CONSTRAINT [PromotionCategories_pkey] PRIMARY KEY CLUSTERED ([promotionId],[categoryId])
);

-- CreateTable
CREATE TABLE [dbo].[PromotionRedemptions] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [promotionId] UNIQUEIDENTIFIER NOT NULL,
    [customerId] UNIQUEIDENTIFIER NOT NULL,
    [orderId] UNIQUEIDENTIFIER NOT NULL,
    [state] NVARCHAR(15) NOT NULL CONSTRAINT [PromotionRedemptions_state_df] DEFAULT 'RESERVED',
    [discountSnapshot] DECIMAL(18,0) NOT NULL,
    [reservedAt] DATETIME2 NOT NULL CONSTRAINT [PromotionRedemptions_reservedAt_df] DEFAULT SYSUTCDATETIME(),
    [expiresAt] DATETIME2,
    [redeemedAt] DATETIME2,
    [releasedAt] DATETIME2,
    CONSTRAINT [PromotionRedemptions_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [PromotionRedemptions_orderId_key] UNIQUE NONCLUSTERED ([orderId])
);

-- CreateTable
CREATE TABLE [dbo].[Reviews] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [customerId] UNIQUEIDENTIFIER NOT NULL,
    [orderId] UNIQUEIDENTIFIER,
    [reservationId] UNIQUEIDENTIFIER,
    [orderItemId] UNIQUEIDENTIFIER,
    [menuItemId] UNIQUEIDENTIFIER,
    [reviewType] NVARCHAR(10) NOT NULL,
    [rating] INT NOT NULL,
    [comment] NVARCHAR(2000) NOT NULL,
    [moderationStatus] NVARCHAR(15) NOT NULL CONSTRAINT [Reviews_moderationStatus_df] DEFAULT 'PUBLISHED',
    [moderationReason] NVARCHAR(500),
    [version] INT NOT NULL CONSTRAINT [Reviews_version_df] DEFAULT 1,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Reviews_createdAt_df] DEFAULT SYSUTCDATETIME(),
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [Reviews_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[Notifications] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [userId] UNIQUEIDENTIFIER NOT NULL,
    [type] NVARCHAR(20) NOT NULL,
    [title] NVARCHAR(200) NOT NULL,
    [message] NVARCHAR(2000) NOT NULL,
    [link] NVARCHAR(500),
    [readAt] DATETIME2,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Notifications_createdAt_df] DEFAULT SYSUTCDATETIME(),
    CONSTRAINT [Notifications_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[AuditLogs] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [actorId] UNIQUEIDENTIFIER,
    [action] NVARCHAR(100) NOT NULL,
    [entityType] NVARCHAR(80) NOT NULL,
    [entityId] NVARCHAR(100) NOT NULL,
    [beforeJson] NVARCHAR(max),
    [afterJson] NVARCHAR(max),
    [reason] NVARCHAR(1000),
    [correlationId] NVARCHAR(100) NOT NULL,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [AuditLogs_createdAt_df] DEFAULT SYSUTCDATETIME(),
    CONSTRAINT [AuditLogs_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[RestaurantSettings] (
    [key] NVARCHAR(100) NOT NULL,
    [value] NVARCHAR(max) NOT NULL,
    [isDemo] BIT NOT NULL CONSTRAINT [RestaurantSettings_isDemo_df] DEFAULT 0,
    [updatedById] UNIQUEIDENTIFIER,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [RestaurantSettings_createdAt_df] DEFAULT SYSUTCDATETIME(),
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [RestaurantSettings_pkey] PRIMARY KEY CLUSTERED ([key])
);

-- CreateTable
CREATE TABLE [dbo].[UploadAssets] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [uploadedById] UNIQUEIDENTIFIER NOT NULL,
    [storageKey] NVARCHAR(200) NOT NULL,
    [publicPath] NVARCHAR(2048),
    [mimeType] NVARCHAR(100) NOT NULL,
    [byteSize] INT NOT NULL,
    [width] INT,
    [height] INT,
    [status] NVARCHAR(15) NOT NULL CONSTRAINT [UploadAssets_status_df] DEFAULT 'QUARANTINED',
    [isPrivate] BIT NOT NULL CONSTRAINT [UploadAssets_isPrivate_df] DEFAULT 1,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [UploadAssets_createdAt_df] DEFAULT SYSUTCDATETIME(),
    CONSTRAINT [UploadAssets_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [UploadAssets_storageKey_key] UNIQUE NONCLUSTERED ([storageKey])
);

-- CreateTable
CREATE TABLE [dbo].[ManualPaymentEvidence] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [paymentId] UNIQUEIDENTIFIER NOT NULL,
    [confirmedById] UNIQUEIDENTIFIER NOT NULL,
    [evidenceAssetId] UNIQUEIDENTIFIER,
    [bankReference] NVARCHAR(150),
    [terminalReference] NVARCHAR(150),
    [note] NVARCHAR(1000) NOT NULL,
    [confirmedAt] DATETIME2 NOT NULL CONSTRAINT [ManualPaymentEvidence_confirmedAt_df] DEFAULT SYSUTCDATETIME(),
    CONSTRAINT [ManualPaymentEvidence_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[Refunds] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [paymentId] UNIQUEIDENTIFIER NOT NULL,
    [requestedById] UNIQUEIDENTIFIER NOT NULL,
    [verifiedById] UNIQUEIDENTIFIER,
    [reason] NVARCHAR(1000) NOT NULL,
    [amount] DECIMAL(18,0) NOT NULL,
    [status] NVARCHAR(15) NOT NULL CONSTRAINT [Refunds_status_df] DEFAULT 'REQUESTED',
    [providerReference] NVARCHAR(150),
    [idempotencyKey] NVARCHAR(100) NOT NULL,
    [verifiedAt] DATETIME2,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Refunds_createdAt_df] DEFAULT SYSUTCDATETIME(),
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [Refunds_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [Refunds_paymentId_key] UNIQUE NONCLUSTERED ([paymentId]),
    CONSTRAINT [Refunds_idempotencyKey_key] UNIQUE NONCLUSTERED ([idempotencyKey])
);

-- CreateTable
CREATE TABLE [dbo].[IdempotencyRecords] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [actorId] UNIQUEIDENTIFIER,
    [actorKey] NVARCHAR(100) NOT NULL,
    [scope] NVARCHAR(100) NOT NULL,
    [key] NVARCHAR(100) NOT NULL,
    [requestHash] NVARCHAR(128) NOT NULL,
    [status] NVARCHAR(15) NOT NULL,
    [responseStatus] INT,
    [responseBody] NVARCHAR(max),
    [expiresAt] DATETIME2 NOT NULL,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [IdempotencyRecords_createdAt_df] DEFAULT SYSUTCDATETIME(),
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [IdempotencyRecords_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [IdempotencyRecords_scope_actorKey_key_key] UNIQUE NONCLUSTERED ([scope],[actorKey],[key])
);

-- CreateTable
CREATE TABLE [dbo].[OutboxEvents] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [aggregateType] NVARCHAR(80) NOT NULL,
    [aggregateId] NVARCHAR(100) NOT NULL,
    [eventType] NVARCHAR(100) NOT NULL,
    [payload] NVARCHAR(max),
    [encryptedPayload] VARBINARY(max),
    [encryptionKeyId] NVARCHAR(80),
    [nonce] VARBINARY(32),
    [authTag] VARBINARY(32),
    [payloadExpiresAt] DATETIME2,
    [attempts] INT NOT NULL CONSTRAINT [OutboxEvents_attempts_df] DEFAULT 0,
    [availableAt] DATETIME2 NOT NULL CONSTRAINT [OutboxEvents_availableAt_df] DEFAULT SYSUTCDATETIME(),
    [leasedUntil] DATETIME2,
    [dispatchedAt] DATETIME2,
    [lastErrorCode] NVARCHAR(80),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [OutboxEvents_createdAt_df] DEFAULT SYSUTCDATETIME(),
    CONSTRAINT [OutboxEvents_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Users_roleCode_status_idx] ON [dbo].[Users]([roleCode], [status]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Users_createdAt_idx] ON [dbo].[Users]([createdAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [UserAddresses_userId_deletedAt_idx] ON [dbo].[UserAddresses]([userId], [deletedAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [RefreshTokens_userId_revokedAt_expiresAt_idx] ON [dbo].[RefreshTokens]([userId], [revokedAt], [expiresAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [RefreshTokens_familyId_idx] ON [dbo].[RefreshTokens]([familyId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [RefreshTokens_replacedById_idx] ON [dbo].[RefreshTokens]([replacedById]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [OTPVerifications_destinationNormalized_purpose_expiresAt_idx] ON [dbo].[OTPVerifications]([destinationNormalized], [purpose], [expiresAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [OTPVerifications_userId_idx] ON [dbo].[OTPVerifications]([userId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [OAuthAccounts_userId_idx] ON [dbo].[OAuthAccounts]([userId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [OAuthFlows_expiresAt_idx] ON [dbo].[OAuthFlows]([expiresAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [PasswordResetGrants_userId_expiresAt_idx] ON [dbo].[PasswordResetGrants]([userId], [expiresAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [AuthAttempts_identifierHash_action_createdAt_idx] ON [dbo].[AuthAttempts]([identifierHash], [action], [createdAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [AuthAttempts_ipHash_createdAt_idx] ON [dbo].[AuthAttempts]([ipHash], [createdAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [AuthAttempts_userId_idx] ON [dbo].[AuthAttempts]([userId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Categories_isActive_sortOrder_idx] ON [dbo].[Categories]([isActive], [sortOrder]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [MenuItems_categoryId_isAvailable_price_idx] ON [dbo].[MenuItems]([categoryId], [isAvailable], [price]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [MenuItems_cuisineType_isAvailable_price_idx] ON [dbo].[MenuItems]([cuisineType], [isAvailable], [price]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [DiningAreas_isActive_sortOrder_idx] ON [dbo].[DiningAreas]([isActive], [sortOrder]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [RestaurantTables_areaId_status_capacity_idx] ON [dbo].[RestaurantTables]([areaId], [status], [capacity]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [RestaurantClosures_areaId_startsAt_endsAt_idx] ON [dbo].[RestaurantClosures]([areaId], [startsAt], [endsAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Reservations_customerId_createdAt_idx] ON [dbo].[Reservations]([customerId], [createdAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Reservations_createdById_idx] ON [dbo].[Reservations]([createdById]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Reservations_areaId_startsAt_status_idx] ON [dbo].[Reservations]([areaId], [startsAt], [status]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Reservations_status_holdExpiresAt_idx] ON [dbo].[Reservations]([status], [holdExpiresAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [ReservationTables_tableId_occupiedFrom_occupiedUntil_idx] ON [dbo].[ReservationTables]([tableId], [occupiedFrom], [occupiedUntil]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [ReservationStatusHistories_reservationId_createdAt_idx] ON [dbo].[ReservationStatusHistories]([reservationId], [createdAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [ReservationStatusHistories_actorId_idx] ON [dbo].[ReservationStatusHistories]([actorId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Orders_customerId_createdAt_idx] ON [dbo].[Orders]([customerId], [createdAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Orders_createdById_idx] ON [dbo].[Orders]([createdById]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Orders_reservationId_idx] ON [dbo].[Orders]([reservationId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Orders_tableId_idx] ON [dbo].[Orders]([tableId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Orders_status_createdAt_idx] ON [dbo].[Orders]([status], [createdAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [OrderItems_orderId_idx] ON [dbo].[OrderItems]([orderId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [OrderItems_menuItemId_orderId_idx] ON [dbo].[OrderItems]([menuItemId], [orderId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [OrderStatusHistories_orderId_createdAt_idx] ON [dbo].[OrderStatusHistories]([orderId], [createdAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [OrderStatusHistories_actorId_idx] ON [dbo].[OrderStatusHistories]([actorId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Payments_orderId_createdAt_idx] ON [dbo].[Payments]([orderId], [createdAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Payments_status_paidAt_idx] ON [dbo].[Payments]([status], [paidAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [PaymentEvents_paymentId_receivedAt_idx] ON [dbo].[PaymentEvents]([paymentId], [receivedAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Promotions_isActive_startsAt_endsAt_idx] ON [dbo].[Promotions]([isActive], [startsAt], [endsAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [PromotionCategories_categoryId_idx] ON [dbo].[PromotionCategories]([categoryId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [PromotionRedemptions_promotionId_customerId_state_idx] ON [dbo].[PromotionRedemptions]([promotionId], [customerId], [state]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [PromotionRedemptions_customerId_idx] ON [dbo].[PromotionRedemptions]([customerId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [PromotionRedemptions_state_expiresAt_idx] ON [dbo].[PromotionRedemptions]([state], [expiresAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Reviews_customerId_createdAt_idx] ON [dbo].[Reviews]([customerId], [createdAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Reviews_orderId_idx] ON [dbo].[Reviews]([orderId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Reviews_reservationId_idx] ON [dbo].[Reviews]([reservationId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Reviews_orderItemId_idx] ON [dbo].[Reviews]([orderItemId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Reviews_menuItemId_moderationStatus_idx] ON [dbo].[Reviews]([menuItemId], [moderationStatus]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Notifications_userId_readAt_createdAt_idx] ON [dbo].[Notifications]([userId], [readAt], [createdAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [AuditLogs_entityType_entityId_createdAt_idx] ON [dbo].[AuditLogs]([entityType], [entityId], [createdAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [AuditLogs_actorId_createdAt_idx] ON [dbo].[AuditLogs]([actorId], [createdAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [RestaurantSettings_updatedById_idx] ON [dbo].[RestaurantSettings]([updatedById]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [UploadAssets_uploadedById_createdAt_idx] ON [dbo].[UploadAssets]([uploadedById], [createdAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [ManualPaymentEvidence_paymentId_idx] ON [dbo].[ManualPaymentEvidence]([paymentId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [ManualPaymentEvidence_confirmedById_idx] ON [dbo].[ManualPaymentEvidence]([confirmedById]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [ManualPaymentEvidence_evidenceAssetId_idx] ON [dbo].[ManualPaymentEvidence]([evidenceAssetId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Refunds_requestedById_idx] ON [dbo].[Refunds]([requestedById]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Refunds_verifiedById_idx] ON [dbo].[Refunds]([verifiedById]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Refunds_status_createdAt_idx] ON [dbo].[Refunds]([status], [createdAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [IdempotencyRecords_actorId_idx] ON [dbo].[IdempotencyRecords]([actorId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [IdempotencyRecords_expiresAt_idx] ON [dbo].[IdempotencyRecords]([expiresAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [OutboxEvents_dispatchedAt_availableAt_idx] ON [dbo].[OutboxEvents]([dispatchedAt], [availableAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [OutboxEvents_aggregateType_aggregateId_idx] ON [dbo].[OutboxEvents]([aggregateType], [aggregateId]);

-- AddForeignKey
ALTER TABLE [dbo].[Users] ADD CONSTRAINT [Users_roleCode_fkey] FOREIGN KEY ([roleCode]) REFERENCES [dbo].[Roles]([code]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[UserAddresses] ADD CONSTRAINT [UserAddresses_userId_fkey] FOREIGN KEY ([userId]) REFERENCES [dbo].[Users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[RefreshTokens] ADD CONSTRAINT [RefreshTokens_userId_fkey] FOREIGN KEY ([userId]) REFERENCES [dbo].[Users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[RefreshTokens] ADD CONSTRAINT [RefreshTokens_replacedById_fkey] FOREIGN KEY ([replacedById]) REFERENCES [dbo].[RefreshTokens]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[OTPVerifications] ADD CONSTRAINT [OTPVerifications_userId_fkey] FOREIGN KEY ([userId]) REFERENCES [dbo].[Users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[OAuthAccounts] ADD CONSTRAINT [OAuthAccounts_userId_fkey] FOREIGN KEY ([userId]) REFERENCES [dbo].[Users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[PasswordResetGrants] ADD CONSTRAINT [PasswordResetGrants_userId_fkey] FOREIGN KEY ([userId]) REFERENCES [dbo].[Users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[AuthAttempts] ADD CONSTRAINT [AuthAttempts_userId_fkey] FOREIGN KEY ([userId]) REFERENCES [dbo].[Users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[MenuItems] ADD CONSTRAINT [MenuItems_categoryId_fkey] FOREIGN KEY ([categoryId]) REFERENCES [dbo].[Categories]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[MenuItemImages] ADD CONSTRAINT [MenuItemImages_menuItemId_fkey] FOREIGN KEY ([menuItemId]) REFERENCES [dbo].[MenuItems]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[RestaurantTables] ADD CONSTRAINT [RestaurantTables_areaId_fkey] FOREIGN KEY ([areaId]) REFERENCES [dbo].[DiningAreas]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[RestaurantClosures] ADD CONSTRAINT [RestaurantClosures_areaId_fkey] FOREIGN KEY ([areaId]) REFERENCES [dbo].[DiningAreas]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Reservations] ADD CONSTRAINT [Reservations_customerId_fkey] FOREIGN KEY ([customerId]) REFERENCES [dbo].[Users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Reservations] ADD CONSTRAINT [Reservations_createdById_fkey] FOREIGN KEY ([createdById]) REFERENCES [dbo].[Users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Reservations] ADD CONSTRAINT [Reservations_areaId_fkey] FOREIGN KEY ([areaId]) REFERENCES [dbo].[DiningAreas]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[ReservationTables] ADD CONSTRAINT [ReservationTables_reservationId_fkey] FOREIGN KEY ([reservationId]) REFERENCES [dbo].[Reservations]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[ReservationTables] ADD CONSTRAINT [ReservationTables_tableId_fkey] FOREIGN KEY ([tableId]) REFERENCES [dbo].[RestaurantTables]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[ReservationStatusHistories] ADD CONSTRAINT [ReservationStatusHistories_reservationId_fkey] FOREIGN KEY ([reservationId]) REFERENCES [dbo].[Reservations]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[ReservationStatusHistories] ADD CONSTRAINT [ReservationStatusHistories_actorId_fkey] FOREIGN KEY ([actorId]) REFERENCES [dbo].[Users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Orders] ADD CONSTRAINT [Orders_customerId_fkey] FOREIGN KEY ([customerId]) REFERENCES [dbo].[Users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Orders] ADD CONSTRAINT [Orders_createdById_fkey] FOREIGN KEY ([createdById]) REFERENCES [dbo].[Users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Orders] ADD CONSTRAINT [Orders_reservationId_fkey] FOREIGN KEY ([reservationId]) REFERENCES [dbo].[Reservations]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Orders] ADD CONSTRAINT [Orders_tableId_fkey] FOREIGN KEY ([tableId]) REFERENCES [dbo].[RestaurantTables]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[OrderItems] ADD CONSTRAINT [OrderItems_orderId_fkey] FOREIGN KEY ([orderId]) REFERENCES [dbo].[Orders]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[OrderItems] ADD CONSTRAINT [OrderItems_menuItemId_fkey] FOREIGN KEY ([menuItemId]) REFERENCES [dbo].[MenuItems]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[OrderStatusHistories] ADD CONSTRAINT [OrderStatusHistories_orderId_fkey] FOREIGN KEY ([orderId]) REFERENCES [dbo].[Orders]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[OrderStatusHistories] ADD CONSTRAINT [OrderStatusHistories_actorId_fkey] FOREIGN KEY ([actorId]) REFERENCES [dbo].[Users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Payments] ADD CONSTRAINT [Payments_orderId_fkey] FOREIGN KEY ([orderId]) REFERENCES [dbo].[Orders]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[PaymentEvents] ADD CONSTRAINT [PaymentEvents_paymentId_fkey] FOREIGN KEY ([paymentId]) REFERENCES [dbo].[Payments]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[PromotionCategories] ADD CONSTRAINT [PromotionCategories_promotionId_fkey] FOREIGN KEY ([promotionId]) REFERENCES [dbo].[Promotions]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[PromotionCategories] ADD CONSTRAINT [PromotionCategories_categoryId_fkey] FOREIGN KEY ([categoryId]) REFERENCES [dbo].[Categories]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[PromotionRedemptions] ADD CONSTRAINT [PromotionRedemptions_promotionId_fkey] FOREIGN KEY ([promotionId]) REFERENCES [dbo].[Promotions]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[PromotionRedemptions] ADD CONSTRAINT [PromotionRedemptions_customerId_fkey] FOREIGN KEY ([customerId]) REFERENCES [dbo].[Users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[PromotionRedemptions] ADD CONSTRAINT [PromotionRedemptions_orderId_fkey] FOREIGN KEY ([orderId]) REFERENCES [dbo].[Orders]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Reviews] ADD CONSTRAINT [Reviews_customerId_fkey] FOREIGN KEY ([customerId]) REFERENCES [dbo].[Users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Reviews] ADD CONSTRAINT [Reviews_orderId_fkey] FOREIGN KEY ([orderId]) REFERENCES [dbo].[Orders]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Reviews] ADD CONSTRAINT [Reviews_reservationId_fkey] FOREIGN KEY ([reservationId]) REFERENCES [dbo].[Reservations]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Reviews] ADD CONSTRAINT [Reviews_orderItemId_fkey] FOREIGN KEY ([orderItemId]) REFERENCES [dbo].[OrderItems]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Reviews] ADD CONSTRAINT [Reviews_menuItemId_fkey] FOREIGN KEY ([menuItemId]) REFERENCES [dbo].[MenuItems]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Notifications] ADD CONSTRAINT [Notifications_userId_fkey] FOREIGN KEY ([userId]) REFERENCES [dbo].[Users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[AuditLogs] ADD CONSTRAINT [AuditLogs_actorId_fkey] FOREIGN KEY ([actorId]) REFERENCES [dbo].[Users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[RestaurantSettings] ADD CONSTRAINT [RestaurantSettings_updatedById_fkey] FOREIGN KEY ([updatedById]) REFERENCES [dbo].[Users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[UploadAssets] ADD CONSTRAINT [UploadAssets_uploadedById_fkey] FOREIGN KEY ([uploadedById]) REFERENCES [dbo].[Users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[ManualPaymentEvidence] ADD CONSTRAINT [ManualPaymentEvidence_paymentId_fkey] FOREIGN KEY ([paymentId]) REFERENCES [dbo].[Payments]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[ManualPaymentEvidence] ADD CONSTRAINT [ManualPaymentEvidence_confirmedById_fkey] FOREIGN KEY ([confirmedById]) REFERENCES [dbo].[Users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[ManualPaymentEvidence] ADD CONSTRAINT [ManualPaymentEvidence_evidenceAssetId_fkey] FOREIGN KEY ([evidenceAssetId]) REFERENCES [dbo].[UploadAssets]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Refunds] ADD CONSTRAINT [Refunds_paymentId_fkey] FOREIGN KEY ([paymentId]) REFERENCES [dbo].[Payments]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Refunds] ADD CONSTRAINT [Refunds_requestedById_fkey] FOREIGN KEY ([requestedById]) REFERENCES [dbo].[Users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Refunds] ADD CONSTRAINT [Refunds_verifiedById_fkey] FOREIGN KEY ([verifiedById]) REFERENCES [dbo].[Users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[IdempotencyRecords] ADD CONSTRAINT [IdempotencyRecords_actorId_fkey] FOREIGN KEY ([actorId]) REFERENCES [dbo].[Users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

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

COMMIT TRAN;

END TRY
BEGIN CATCH

IF @@TRANCOUNT > 0
BEGIN
    ROLLBACK TRAN;
END;
THROW

END CATCH
