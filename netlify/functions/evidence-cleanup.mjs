// Included in the configured plan allowance. No external scheduling subscription.
const cleanup = async () => {
 const origin=process.env.APP_URL,secret=process.env.CRON_SECRET;
 if(!origin||!secret||secret.length<32)throw new Error('Configure APP_URL and CRON_SECRET for cleanup.');
 const response=await fetch(new URL('/api/jobs/dispatch',origin),{method:'POST',headers:{Authorization:`Bearer ${secret}`},signal:AbortSignal.timeout(25000),redirect:'error'});
 if(!response.ok)throw new Error(`Cleanup returned HTTP ${response.status}; next hourly run will retry.`);
 return new Response(null,{status:204});
};

export default cleanup;
export const config={schedule:'@hourly'};
