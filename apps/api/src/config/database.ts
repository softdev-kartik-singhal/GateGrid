import mongoose from 'mongoose';

export async function databaseReady() {
  const db = mongoose.connection.db;
  if (!db || mongoose.connection.readyState !== 1) return false;
  try {
    const hello = await db.admin().command({ hello: 1 }, { timeoutMS: 2000 });
    return Boolean(hello.setName && hello.isWritablePrimary);
  } catch {
    return false;
  }
}

export async function connectDatabase(uri: string) {
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 5000,
    autoIndex: false,
    autoCreate: false,
  });
  if (!(await databaseReady())) throw new Error('A writable MongoDB replica set is required');
  // Create constraints before accepting concurrent traffic.
  for (const model of Object.values(mongoose.models)) {
    await model.createCollection();
    await model.createIndexes();
  }
}

export function isDuplicateKey(error: unknown) {
  return error instanceof mongoose.mongo.MongoServerError && error.code === 11000;
}
