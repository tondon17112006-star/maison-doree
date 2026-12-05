-- Additive review moderation policy. No rows are updated or deleted.
-- All previously valid PUBLISHED/HIDDEN rows remain valid and unchanged.
BEGIN TRY
    BEGIN TRAN;

    ALTER TABLE [dbo].[Reviews] DROP CONSTRAINT [CK_Reviews_Moderation];
    ALTER TABLE [dbo].[Reviews] WITH CHECK ADD CONSTRAINT [CK_Reviews_Moderation]
      CHECK ([moderationStatus] COLLATE Latin1_General_100_BIN2 IN (N'PENDING',N'PUBLISHED',N'REJECTED',N'HIDDEN'));

    ALTER TABLE [dbo].[Reviews] DROP CONSTRAINT [Reviews_moderationStatus_df];
    ALTER TABLE [dbo].[Reviews] ADD CONSTRAINT [Reviews_moderationStatus_df]
      DEFAULT N'PENDING' FOR [moderationStatus];

    COMMIT TRAN;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRAN;
    THROW;
END CATCH;
