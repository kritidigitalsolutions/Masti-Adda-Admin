const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const cookieParser = require("cookie-parser");
const path = require("path");
const connectDB = require("./config/db");
const createDefaultAdmin = require("./utils/createDefaultAdmin");

require("dotenv").config();

const app = express();

// Connect Database and Create Admin (for Serverless/Vercel)
if (process.env.VERCEL) {
  connectDB().then(() => {
    createDefaultAdmin();
  });
}

// ========================================
// MIDDLEWARES
// ========================================
// app.use(
//   helmet({
//     crossOriginResourcePolicy: { policy: "cross-origin" },
//   })
// );


// BunnyCDN handles all file serving â€” no local /uploads static route needed



const frontendUrls = process.env.FRONTEND_URL
  ? process.env.FRONTEND_URL.split(",").map(url => url.trim().replace(/\/$/, ""))
  : [];
const adminUrls = process.env.ADMIN_URL
  ? process.env.ADMIN_URL.split(",").map(url => url.trim().replace(/\/$/, ""))
  : [];

const defaultAllowed = [
  "http://localhost:5173",
  "https://admin.mastiadda.in"
];

const allowedOrigins = [...new Set([...frontendUrls, ...adminUrls, ...defaultAllowed])];

const corsOptions = {
  origin: (origin, callback) => {
    // Allow requests with no origin (like mobile apps or curl requests)
    if (!origin) {
      return callback(null, true);
    }

    // Check exact matches or wildcard
    if (allowedOrigins.includes(origin) || allowedOrigins.includes("*")) {
      return callback(null, true);
    }

    // Dynamic pattern matching for development / Vercel preview environments
    const isLocalhost = origin.includes("localhost") || origin.includes("127.0.0.1") || origin.includes("192.168");
    const isMastiAddaDomain = origin.endsWith(".vercel.app") && (origin.includes("masti-adda") || origin.includes("sigma"));

    if (isLocalhost || isMastiAddaDomain) {
      return callback(null, true);
    }

    callback(new Error("Not allowed by CORS"));
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With", "Accept", "X-Analytics-Context"]
};
app.use(require("./middlewares/apiTrace.middleware").makeApiTrace());
app.use(cors(corsOptions));
app.use((req, res, next) => {
  if (req.method === "OPTIONS") {
    return res.sendStatus(204);
  }

  return next();
});

app.use(
  express.json({
    verify: (req, res, buf) => {
      req.rawBody = buf;
    },
  })
);

app.use(
  express.urlencoded({
    extended: true,
  })
);

app.use(cookieParser());
app.use(require("./middlewares/analyticsActivity.middleware").makeAnalyticsActivity());

// ========================================
// HEALTH CHECK
// ========================================
app.get("/", (req, res) => {
  res.send(
    "Masti Adda Backend Running ðŸš€"
  );
});


// ========================================
// ADMIN ROUTES
// ========================================
const adminAuthRoutes = require(
  "./routes/admin/auth.routes"
);

const adminUserRoutes = require(
  "./routes/admin/user.routes"
);

const movieRoutes = require(
  "./routes/admin/movie.routes"
);

const seriesRoutes = require(
  "./routes/admin/series.routes"
);

const episodeRoutes = require(
  "./routes/admin/episode.routes"
);


const movieUserRoutes = require("./routes/user/movie.routes");
const seriesUserRoutes = require("./routes/user/series.routes");
const episodeUserRoutes = require("./routes/user/episode.routes");
const contentAdminRoutes = require("./routes/admin/content.routes");
const contentUserRoutes = require("./routes/user/content.routes");
const searchAdminRoutes = require("./routes/admin/search.routes");

const microdramaAdminRoutes = require("./routes/admin/microdrama.routes");
const microdramasEpisodeAdminRoutes = require("./routes/admin/microdramasEpisode.routes");
const microdramaUserRoutes = require("./routes/user/microdrama.routes");
const microdramasEpisodeUserRoutes = require("./routes/user/microdramasEpisode.routes");

const updateUpcomingStatus = require("./middlewares/updateUpcomingStatus.middleware");

app.use(
  "/api/admin/auth",
  adminAuthRoutes
);

app.use(
  "/api/admin/users",
  adminUserRoutes
);

app.use(
  "/api/admin/user",
  adminUserRoutes
);

const adminDeleteAccountRoutes = require("./routes/admin/deleteAccountRequest.routes");
app.use("/api/admin/delete-account-requests", adminDeleteAccountRoutes);

app.use(
  "/api/admin/movies",
  updateUpcomingStatus,
  movieRoutes
);

app.use(
  "/api/admin/series",
  updateUpcomingStatus,
  seriesRoutes
);

app.use(
  "/api/admin/episodes",
  episodeRoutes
);

app.use(
  "/api/admin/content",
  updateUpcomingStatus,
  contentAdminRoutes
);

app.use(
  "/api/admin/search",
  searchAdminRoutes
);


app.use(
  "/api/admin/microdramas",
  microdramaAdminRoutes
);

app.use(
  "/api/admin/microdramas-episodes",
  microdramasEpisodeAdminRoutes
);

const adminAIReelRoutes = require("./routes/admin/aiReel.routes");
app.use("/api/admin/ai-reels", adminAIReelRoutes);

app.use(
  "/api/microdramas",
  microdramaUserRoutes
);

app.use(
  "/api/microdramas-episodes",
  microdramasEpisodeUserRoutes
);


// // ========================================
// // USER ROUTES
// // ========================================
const authRoutes = require(
  "./routes/user/auth.routes"
);

const userRoutes = require(
  "./routes/user/user.routes"
);

app.use(
  "/api/auth",
  authRoutes
);

app.use(
  "/api/user",
  userRoutes
);

const userDeleteAccountRoutes = require("./routes/user/deleteAccountRequest.routes");
app.use("/api/user/delete-account-request", userDeleteAccountRoutes);
app.use("/api/user/delete-account-requests", userDeleteAccountRoutes);

// ========================================
// CONTENT PREFERENCE ROUTES
// ========================================
const preferenceRoutes = require(
  "./routes/user/preference.routes"
);
app.use(
  "/api/preferences",
  preferenceRoutes
);

// ========================================
// NOTIFICATION SETTINGS ROUTES
// ========================================
const notificationSettingsRoutes = require("./routes/user/notificationSettings.routes");
app.use("/api/notification-settings", notificationSettingsRoutes);

// ========================================
// CONTINUE WATCHING / WATCH PROGRESS ROUTES
// ========================================
const watchProgressRoutes = require("./routes/user/watchProgress.routes");
app.use("/api/continue-watching", watchProgressRoutes);
app.use("/api/watch-progress", watchProgressRoutes);

app.use("/api/movies", updateUpcomingStatus, movieUserRoutes);

app.use("/api/series", updateUpcomingStatus, seriesUserRoutes);

app.use("/api/episodes", episodeUserRoutes);

app.use("/api/content", updateUpcomingStatus, contentUserRoutes);

// legal routes for admin
const adminLegal = require("./routes/admin/legal.routes");
app.use("/api/admin/legal", adminLegal);

// legal routes for user
const userLegal = require("./routes/user/legal.routes");
app.use("/api/legal", userLegal);


// help routes
const helpAdminRoutes = require("./routes/admin/help.routes");
const helpUserRoutes = require("./routes/user/help.routes");

app.use("/api/admin/help", helpAdminRoutes);
app.use("/api/help", helpUserRoutes);

// category routes
const adminCategoryRoutes = require("./routes/admin/category.routes");
const userCategoryRoutes = require("./routes/user/category.routes");
app.use("/api/admin/categories", adminCategoryRoutes);
app.use("/api/categories", userCategoryRoutes);

// Audio Stories routes
const adminAudioCategoryRoutes = require("./routes/admin/audioCategory.routes");
const adminAudioStoryRoutes = require("./routes/admin/audioStory.routes");
const adminAudioEpisodeRoutes = require("./routes/admin/audioEpisode.routes");

const userAudioCategoryRoutes = require("./routes/user/audioCategory.routes");
const userAudioStoryRoutes = require("./routes/user/audioStory.routes");
const userAudioEpisodeRoutes = require("./routes/user/audioEpisode.routes");
const userAudioProgressRoutes = require("./routes/user/audioProgress.routes");

app.use("/api/admin/audio-categories", adminAudioCategoryRoutes);
app.use("/api/admin/audio-stories", updateUpcomingStatus, adminAudioStoryRoutes);
app.use("/api/admin/audio-episodes", adminAudioEpisodeRoutes);

app.use("/api/audio-categories", userAudioCategoryRoutes);
app.use("/api/audio-stories", updateUpcomingStatus, userAudioStoryRoutes);
app.use("/api/audio-episodes", userAudioEpisodeRoutes);
app.use("/api/audio-progress", userAudioProgressRoutes);


//company routes
const adminCompanyRoutes = require("./routes/admin/companyInfo.routes");
const userCompanyRoutes = require("./routes/user/companyInfo.routes");
app.use("/api/admin/companyInfo", adminCompanyRoutes);
app.use("/api/companyInfo", userCompanyRoutes);

//rating routes
const ratingRoutes = require("./routes/user/rating.routes");
app.use("/api/rating", ratingRoutes);

//plan routes
const adminPlanRoutes = require("./routes/admin/plan.routes");
const userPlanRoutes = require("./routes/user/plan.routes");

app.use("/api/admin/plan", adminPlanRoutes);
app.use("/api/admin/plans", adminPlanRoutes);
app.use("/api/plan", userPlanRoutes);
app.use("/api/plans", userPlanRoutes);

// promo routes
const adminPromoRoutes = require("./routes/admin/promo.routes");
app.use("/api/admin/promo", adminPromoRoutes);
const userPromoRoutes = require("./routes/user/promo.routes");
app.use("/api/promo", userPromoRoutes);

// voucher routes for admin
const adminVoucherRoutes = require("./routes/admin/voucher.routes");
app.use("/api/admin/voucher", adminVoucherRoutes);

// voucher routes for user
const userVoucherRoutes = require("./routes/user/voucher.routes");
app.use("/api/voucher", userVoucherRoutes);

// subscription routes
const adminSubscriptionRoutes = require("./routes/admin/subscription.routes");
const userSubscriptionRoutes = require("./routes/user/subscription.routes");

app.use("/api/admin/subscription", adminSubscriptionRoutes);
app.use("/api/admin/payment", adminSubscriptionRoutes);
app.use("/api/admin/payments", adminSubscriptionRoutes);
app.use("/api/subscription", userSubscriptionRoutes);

//watchlist routes
const watchlistRoutes = require("./routes/user/watchlist.routes");
app.use("/api/watchlist", watchlistRoutes);

//notification routes
const adminNotificationRoutes = require("./routes/admin/notification.routes");
const userNotificationRoutes = require("./routes/user/notification.routes");
app.use("/api/admin/notifications", adminNotificationRoutes);
app.use("/api/admin/activity", require("./routes/admin/activity.routes"));
app.use("/api/admin/analytics", require("./routes/admin/analytics.routes"));
app.use("/api/notifications", userNotificationRoutes);

//interactions routes
const interactionRoutes = require("./routes/user/interation.routes");
app.use("/api/interaction", interactionRoutes);

const userAIReelRoutes = require("./routes/user/aiReel.routes");
app.use("/api/ai-reels", userAIReelRoutes);

// ================SabPaisa Payment Gateway===============
const paymentRoutes = require("./routes/user/payment.routes");
app.use("/api/payment", paymentRoutes);

// SUPPORT ROUTES
const userSupportRoutes = require(
  "./routes/user/support.routes"
);

const adminSupportRoutes = require(
  "./routes/admin/support.routes"
);

app.use(
  "/api/support",
  userSupportRoutes
);

app.use(
  "/api/admin/support",
  adminSupportRoutes
);

//intro screen
const adminIntroScreenRoutes = require("./routes/admin/introScreen.routes");
const introScreenRoutes = require("./routes/user/introScreen.routes");

app.use(
  "/api/admin/intro-screens",
  adminIntroScreenRoutes
);

app.use(
  "/api/intro-screens",
  introScreenRoutes
);

// ========================================
// HOME BANNER ROUTES
// ========================================
const adminHomeBannerRoutes = require("./routes/admin/homeBanner.routes");
const homeBannerRoutes = require("./routes/user/homeBanner.routes");
app.use(
  "/api/admin/home-banners",
  adminHomeBannerRoutes
);

app.use(
  "/api/home-banners",
  homeBannerRoutes
);

// ========================================
// WEBPAGE LAYOUT ROUTES
// ========================================
const adminWebpageLayoutRoutes = require("./routes/admin/webpageLayout.routes");
const userWebpageLayoutRoutes = require("./routes/user/webpageLayout.routes");
app.use("/api/admin/webpage-layout", adminWebpageLayoutRoutes);
app.use("/api/webpage-layout", userWebpageLayoutRoutes);

// ========================================
// COMMENTS ROUTES
// ========================================
const commentRoutes = require("./routes/user/comment.routes");
app.use("/api/comments", commentRoutes);
app.use("/api/v1/app/comments", commentRoutes);

// ========================================
// EXPORT
// ========================================
module.exports = app;
