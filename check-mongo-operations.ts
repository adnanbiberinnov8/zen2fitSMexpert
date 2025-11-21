import mongoose from 'mongoose';

async function checkMongoOperations() {
  await mongoose.connect(process.env.MONGODB_URI!);
  
  console.log('\n📊 Checking MongoDB current operations...\n');
  
  try {
    const db = mongoose.connection.db;
    if (!db) throw new Error('DB not connected');
    
    const currentOps = await db.admin().command({ currentOp: true });
    
    const longRunningOps = currentOps.inprog.filter((op: any) => 
      op.secs_running && op.secs_running > 10
    );
    
    if (longRunningOps.length === 0) {
      console.log('✅ No long-running operations found (>10 seconds)');
      
      // Check for any aggregations
      const aggregations = currentOps.inprog.filter((op: any) => 
        op.command && op.command.aggregate
      );
      
      if (aggregations.length > 0) {
        console.log(`\n Found ${aggregations.length} aggregation(s):`);
        aggregations.forEach((op: any, i: number) => {
          console.log(`  ${i + 1}. Collection: ${op.command.aggregate}`);
          console.log(`     Running: ${op.secs_running || 0} seconds`);
        });
      }
    } else {
      console.log(`⏱️  Found ${longRunningOps.length} long-running operation(s):\n`);
      
      longRunningOps.forEach((op: any, i: number) => {
        console.log(`${i + 1}. Operation: ${op.op}`);
        console.log(`   Namespace: ${op.ns}`);
        console.log(`   Running for: ${op.secs_running} seconds (${(op.secs_running / 60).toFixed(1)} minutes)`);
        
        if (op.command) {
          if (op.command.aggregate) {
            console.log(`   Type: Aggregation on ${op.command.aggregate}`);
            console.log(`   Pipeline stages: ${op.command.pipeline?.length || 0}`);
          } else if (op.command.find) {
            console.log(`   Type: Find on ${op.command.find}`);
          } else {
            console.log(`   Command: ${Object.keys(op.command).join(', ')}`);
          }
        }
        
        if (op.msg) {
          console.log(`   Status: ${op.msg}`);
        }
        console.log('');
      });
    }
    
  } catch (error: any) {
    console.error('❌ Error checking operations:', error.message);
  }
  
  await mongoose.disconnect();
}

checkMongoOperations().catch(console.error);
