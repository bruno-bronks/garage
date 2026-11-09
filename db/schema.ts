import {sqliteTable,text,primaryKey} from 'drizzle-orm/sqlite-core';
// Only encrypted provider credentials. User IDs come from Sites authentication.
export const integrationSecrets=sqliteTable('integration_secrets',{
 ownerId:text('owner_id').notNull(),
 provider:text('provider').notNull(),
 ciphertext:text('ciphertext').notNull(),
 nonce:text('nonce').notNull(),
 updatedAt:text('updated_at').notNull(),
},table=>[primaryKey({columns:[table.ownerId,table.provider]})]);
