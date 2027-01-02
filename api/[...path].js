import adminApplications from "../server/api/admin-applications.js";
import adminLandlords from "../server/api/admin-landlords.js";
import caretakerEnquiries from "../server/api/caretaker-enquiries.js";
import caretakerInvitations from "../server/api/caretaker-invitations.js";
import caretakerTenants from "../server/api/caretaker-tenants.js";
import caretakerFinances from "../server/api/caretaker-finances.js";
import enquiries from "../server/api/enquiries.js";
import health from "../server/api/health.js";
import aiWorkforce from "../server/api/ai-workforce.js";
import aiWorkforceRun from "../server/api/ai-workforce-run.js";
import aiWorkforceLive from "../server/api/ai-workforce-live.js";
import aiWorkforceGroqTurn from "../server/api/ai-workforce-groq-turn.js";
import aiWorkforceGeminiTurn from "../server/api/ai-workforce-gemini-turn.js";
import aiWorkforceTranscribe from "../server/api/ai-workforce-transcribe.js";
import aiWorkforceTts from "../server/api/ai-workforce-tts.js";
import aiWorkforceLivekitToken from "../server/api/ai-workforce-livekit-token.js";
import aiWorkforceMeetingSave from "../server/api/ai-workforce-meeting-save.js";
import aiWorkforceMeetings from "../server/api/ai-workforce-meetings.js";
import aiWorkforceMeetingAbort from "../server/api/ai-workforce-meeting-abort.js";
import authConfig from "../server/api/auth-config.js";
import landlordFinances from "../server/api/landlord-finances.js";
import me from "../server/api/me.js";
import messages from "../server/api/messages.js";
import moveOuts from "../server/api/move-outs.js";
import portfolio from "../server/api/portfolio.js";
import profilePhoto from "../server/api/profile-photo.js";
import referralOffers from "../server/api/referral-offers.js";
import register from "../server/api/register.js";
import subscriptions from "../server/api/subscriptions.js";
import serviceRequests from "../server/api/service-requests.js";
import tenantHome from "../server/api/tenant-home.js";
import vacancies from "../server/api/vacancies.js";

const handlers = {
  "admin-applications": adminApplications,
  "admin-landlords": adminLandlords,
  "ai-workforce": aiWorkforce,
  "ai-workforce-run": aiWorkforceRun,
  "ai-workforce-live": aiWorkforceLive,
  "ai-workforce-groq-turn": aiWorkforceGroqTurn,
  "ai-workforce-gemini-turn": aiWorkforceGeminiTurn,
  "ai-workforce-transcribe": aiWorkforceTranscribe,
  "ai-workforce-tts": aiWorkforceTts,
  "ai-workforce-livekit-token": aiWorkforceLivekitToken,
  "ai-workforce-meeting-save": aiWorkforceMeetingSave,
  "ai-workforce-meetings": aiWorkforceMeetings,
  "ai-workforce-meeting-abort": aiWorkforceMeetingAbort,
  "auth-config": authConfig,
  "caretaker-enquiries": caretakerEnquiries,
  "caretaker-invitations": caretakerInvitations,
  "caretaker-tenants": caretakerTenants,
  "caretaker-finances": caretakerFinances,
  "enquiries": enquiries,
  "health": health,
  "landlord-finances": landlordFinances,
  "me": me,
  "messages": messages,
  "move-outs": moveOuts,
  "portfolio": portfolio,
  "profile-photo": profilePhoto,
  "referral-offers": referralOffers,
  "register": register,
  "subscriptions": subscriptions,
  "service-requests": serviceRequests,
  "tenant-home": tenantHome,
  "vacancies": vacancies,
};

export default async function handler(req, res) {
  const pathname = new URL(req.url || "/", "http://localhost").pathname;
  const route = pathname.replace(/^\/api\/?/, "").replace(/\/+$/, "");
  const routeHandler = handlers[route];
  if (!routeHandler) return res.status(404).json({ error: "API route not found." });
  return routeHandler(req, res);
}
