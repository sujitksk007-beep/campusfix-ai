import twilio from 'twilio';
import { paidDeliveryDisabled } from './zero-cost';

/** Generate direct 1-click WhatsApp Web / App link */
export function getWhatsAppWebLink(phone: string, message: string): string {
  let cleanPhone = phone.replace(/[^0-9]/g, "");
  if (!cleanPhone.startsWith("91") && cleanPhone.length === 10) {
    cleanPhone = "91" + cleanPhone;
  }
  return `https://api.whatsapp.com/send?phone=${cleanPhone}&text=${encodeURIComponent(message)}`;
}

export const sendWhatsAppNotification = async (
  toWhatsAppNumber: string,
  message: string,
  mediaUrl?: string
) => {
  if (paidDeliveryDisabled()) return null;
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const fromNumber = process.env.TWILIO_WHATSAPP_NUMBER;

  if (!accountSid || !authToken || !fromNumber) {
    console.warn('Twilio credentials not configured. Skipping automated Twilio WhatsApp notification.');
    return null;
  }

  const client = twilio(accountSid, authToken);

  try {
    let cleanNumber = toWhatsAppNumber.replace(/[^0-9+]/g, "");
    if (!cleanNumber.startsWith("+")) cleanNumber = "+91" + cleanNumber;
    const formattedToNumber = cleanNumber.startsWith('whatsapp:') 
      ? cleanNumber 
      : `whatsapp:${cleanNumber}`;

    const formattedFromNumber = fromNumber.startsWith('whatsapp:')
      ? fromNumber
      : `whatsapp:${fromNumber}`;

    const messagePayload: { body: string; from: string; to: string; mediaUrl?: string[] } = {
      body: message,
      from: formattedFromNumber,
      to: formattedToNumber
    };

    if (mediaUrl) {
      messagePayload.mediaUrl = [mediaUrl];
    }

    const response = await client.messages.create(messagePayload);
    console.log(`WhatsApp message sent to ${formattedToNumber}, SID: ${response.sid}`);
    return response;
  } catch (error) {
    console.error('Error sending WhatsApp message via Twilio:', error);
    throw error;
  }
};

export async function processMessageQueue(db: import("@supabase/supabase-js").SupabaseClient) {
  if (paidDeliveryDisabled()) return { processed: 0, configured: false, reason: "Paid messaging is disabled. In-app notifications remain available." };
  if (!process.env.TWILIO_ACCOUNT_SID || !process.env.TWILIO_AUTH_TOKEN || !process.env.TWILIO_WHATSAPP_NUMBER) {
    return { processed: 0, configured: false, reason: "WhatsApp credentials are not configured. Messages remain queued." };
  }
  const { data: notifications, error } = await db.rpc("claim_message_jobs", { p_limit: 10 });
  if (error) throw new Error("Unable to claim WhatsApp messages.");
  if (!notifications || notifications.length === 0) return { processed: 0, errors: [] };

  const results = [];
  for (const notif of notifications) {
    let status = "failed";
    let errorMsg = null;

    try {
      const { data: profile } = await db.from("profiles").select("whatsapp_number, phone").eq("id", notif.user_id).single();
      const phone = profile?.whatsapp_number || profile?.phone;

      if (!phone) {
        status = "skipped";
        errorMsg = "No phone number available.";
      } else {
        const twilioSid = process.env.TWILIO_ACCOUNT_SID;
        if (!twilioSid) {
          status = "skipped";
          errorMsg = "Twilio credentials not configured. In-app fallback used.";
        } else {
          const sent = await sendWhatsAppNotification(phone, `🚨 *${notif.title}*\n\n${notif.body}`);
          if (!sent?.sid) throw new Error("The provider did not accept the WhatsApp message.");
          status = "sent";
        }
      }
    } catch (err: unknown) {
      errorMsg = err instanceof Error ? err.message : "Failed to send message";
      // Retry only a definite provider rejection, never an ambiguous transport failure.
      if (err && typeof err === "object" && "status" in err && err.status === 429 && notif.message_attempts < 3) {
        status = "queued";
      } else {
        status = "failed";
      }
    }

    const { error: updateErr } = await db.from("notifications")
      .update({ message_status: status, message_error: errorMsg })
      .eq("id", notif.id);
      
    if (updateErr) {
      results.push({ id: notif.id, error: updateErr.message });
    } else {
      results.push({ id: notif.id, status, error: errorMsg });
    }
  }

  return { processed: notifications.length, results };
}
