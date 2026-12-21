const mongoose = require("mongoose");
const User = require("../../models/user.model");
const { getRegistrationTotals } = require("../../services/dashboardMetrics.service");
const Subscription = require("../../models/subscription.model");
const Plan = require("../../models/plan.model");
const Watchlist = require("../../models/watchlist.model");
const SupportTicket = require("../../models/supportTicket.model");
const SupportMessage = require("../../models/supportMessage.model");
const Rating = require("../../models/rating.model");

const Interaction = require("../../models/interaction.model");
const Notification = require("../../models/notification.model");
const Voucher = require("../../models/voucher.model");
const OTP = require("../../models/user.otp.model");
const WatchProgress = require("../../models/watchProgress.model");
const AudioProgress = require("../../models/audioProgress.model");
const Comment = require("../../models/comment.model");
const AIReelWatch = require("../../models/aiReelWatch.model");
const AIReelUserState = require("../../models/aiReelUserState.model");
const AIReelFeedSession = require("../../models/aiReelFeedSession.model");


// ========================================
// GET ALL USERS
// ========================================
exports.getAllUsers = async (
    req,
    res
) => {
    try {
        const page = parseInt(req.query.page, 10) || 1;
        const limit = parseInt(req.query.limit, 10) || 10;
        const skip = (page - 1) * limit;
        const search = req.query.search || "";
        const subFilter = req.query.subFilter || "";
        const activeAccess = { status: "active", endDate: { $gte: new Date() } };

        // Build database query filter
        let dbQuery = {};
        if (search) {
            const searchRegex = new RegExp(search, "i");
            dbQuery = {
                $or: [
                    { name: searchRegex },
                    { email: searchRegex },
                    { phone: searchRegex }
                ]
            };
        }

        if (subFilter) {
            const activeSubscriptions = await Subscription.find(activeAccess).select("user").lean();
            const subscribedUserIds = activeSubscriptions.filter(s => s.user).map(s => s.user.toString());
            if (subFilter === "subscribed") {
                dbQuery._id = { $in: subscribedUserIds };
            } else if (subFilter === "unsubscribed") {
                dbQuery._id = { $nin: subscribedUserIds };
            }
        }

        // Run counts and page data query concurrently (Promise.all) for maximum speed
        const [totalUsers, totalActive, totalBlocked, users] = await Promise.all([
            User.countDocuments(dbQuery),
            User.countDocuments({ status: { $ne: "Blocked" } }),
            User.countDocuments({ status: "Blocked" }),
            User.find(dbQuery)
                .select("-__v")
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limit)
                .lean(),
        ]);

        const userIds = users.map(user => user._id);
        const [subscriptions, recentClaims] = userIds.length ? await Promise.all([
            Subscription.find({ user: { $in: userIds }, ...activeAccess })
                .sort({ endDate: -1, _id: -1 }).populate("plan", "name").lean(),
            Subscription.aggregate([
                { $match: { user: { $in: userIds }, $or: [{ voucherCode: { $gt: "" } }, { promoCode: { $gt: "" } }] } },
                { $sort: { startDate: -1, _id: -1 } },
                { $group: { _id: "$user", voucherCode: { $first: "$voucherCode" }, promoCode: { $first: "$promoCode" } } }
            ]),
        ]) : [[], []];

        const activeByUser = new Map();
        for (const sub of subscriptions) {
            const id = String(sub.user);
            if (!activeByUser.has(id)) activeByUser.set(id, sub);
        }
        const claimsByUser = new Map(recentClaims.map(row => [String(row._id), {
            type: row.voucherCode ? "voucher" : "promo",
            code: row.voucherCode || row.promoCode,
        }]));
        const usersWithPlans = users.map(user => {
            const activeSub = activeByUser.get(String(user._id));
            return {
                ...(user.toObject ? user.toObject() : user),
                plan: activeSub?.plan?.name ?? null,
                hasActiveSubscription: Boolean(activeSub),
                latestCodeClaim: claimsByUser.get(String(user._id)) || null
            };
        });

        res.status(200).json({
            success: true,
            total: totalUsers,
            active: totalActive,
            blocked: totalBlocked,
            page,
            limit,
            pages: Math.ceil(totalUsers / limit),
            count: usersWithPlans.length,
            users: usersWithPlans,
        });

    } catch (error) {
        console.error(
            "Get Users Error:",
            error
        );

        res.status(500).json({
            success: false,
            message: "Server error",
        });
    }
};


// ========================================
// GET SINGLE USER
// ========================================
exports.getSingleUser = async (
    req,
    res
) => {
    try {
        const user = await User.findById(
            req.params.id
        ).select("-__v");

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found",
            });
        }

        res.status(200).json({
            success: true,
            user,
        });

    } catch (error) {
        console.error(
            "Get Single User Error:",
            error
        );

        res.status(500).json({
            success: false,
            message: "Server error",
        });
    }
};


// ========================================
// DELETE USER
// ========================================
exports.deleteUser = async (
    req,
    res
) => {
    try {
        const userId = req.params.id;
        const user = await User.findById(userId);

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found",
            });
        }

        // 1. Delete user from User collection
        await User.findByIdAndDelete(userId);

        // 2. Cascade delete related collections:

        // Subscription
        await Subscription.deleteMany({ user: userId });

        // Watchlist
        await Watchlist.deleteMany({ user: userId });

        // Support tickets and messages
        const supportTickets = await SupportTicket.find({ user: userId });
        const ticketIds = supportTickets.map(t => t._id);
        await SupportMessage.deleteMany({ ticket: { $in: ticketIds } });
        await SupportTicket.deleteMany({ user: userId });

        // Ratings
        await Rating.deleteMany({ user: userId });



        // Interactions (likes, dislikes, follows, bookmarks)
        await Interaction.deleteMany({ user: userId });



        // Notifications
        await Notification.deleteMany({ targetUser: userId });
        await Notification.updateMany(
            {},
            {
                $pull: {
                    readBy: { user: userId },
                    deletedBy: { user: userId }
                }
            }
        );

        // Watch progress (videos)
        await WatchProgress.deleteMany({ user: userId });

        // Audio progress (audio stories)
        await AudioProgress.deleteMany({ user: userId });

        // Comments
        await Comment.deleteMany({ user: userId });

        // AI Reels Watch history & state
        await AIReelWatch.deleteMany({ user: userId });
        await AIReelUserState.deleteMany({ user: userId });
        await AIReelFeedSession.deleteMany({ user: userId });

        // OTP records by phone
        if (user.phone) {
            await OTP.deleteMany({ phone: user.phone });
        }

        // Unlink/Reset Voucher usedBy field
        await Voucher.updateMany(
            { usedBy: userId },
            { $set: { usedBy: null, isUsed: false } }
        );

        res.status(200).json({
            success: true,
            message: "User and all related data deleted successfully",
        });

    } catch (error) {
        console.error(
            "Delete User Error:",
            error
        );

        res.status(500).json({
            success: false,
            message: "Server error during cascade deletion",
        });
    }
};

exports.getRegistrationStats = async (req, res) => {
    try {
        const data = await getRegistrationTotals(User);
        res.status(200).json({ success: true, data });
    } catch (error) {
        console.error("Get Registration Stats Error:", error);
        res.status(500).json({
            success: false,
            message: "Server error",
        });
    }
};

exports.getUserGrowth = async (req, res) => {
    try {
        const period = (req.query.period || req.query.timeframe || "weekly").toLowerCase();
        const daysOfWeek = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
        const monthsOfYear = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
        const growthPromises = [];

        if (period === "yearly" || period === "year") {
            const currentYear = new Date().getFullYear();
            const startYear = currentYear - 4;

            for (let yr = startYear; yr <= currentYear; yr++) {
                const start = new Date(yr, 0, 1, 0, 0, 0, 0);
                const end = new Date(yr + 1, 0, 1, 0, 0, 0, 0);

                growthPromises.push(
                    User.countDocuments({ createdAt: { $gte: start, $lt: end } }).then((count) => ({
                        day: yr.toString(),
                        label: yr.toString(),
                        users: count,
                    }))
                );
            }
        } else if (period === "monthly" || period === "month") {
            const currentYear = new Date().getFullYear();

            for (let m = 0; m < 12; m++) {
                const start = new Date(currentYear, m, 1, 0, 0, 0, 0);
                const end = new Date(currentYear, m + 1, 1, 0, 0, 0, 0);

                growthPromises.push(
                    User.countDocuments({ createdAt: { $gte: start, $lt: end } }).then((count) => ({
                        day: monthsOfYear[m],
                        label: monthsOfYear[m],
                        users: count,
                    }))
                );
            }
        } else {
            // Weekly: Last 7 days
            for (let i = 6; i >= 0; i--) {
                const d = new Date();
                d.setDate(d.getDate() - i);
                d.setHours(0, 0, 0, 0);

                const nextD = new Date(d);
                nextD.setDate(nextD.getDate() + 1);

                growthPromises.push(
                    User.countDocuments({ createdAt: { $gte: d, $lt: nextD } }).then((count) => ({
                        day: daysOfWeek[d.getDay()],
                        label: daysOfWeek[d.getDay()],
                        users: count,
                    }))
                );
            }
        }

        const growthData = await Promise.all(growthPromises);

        res.status(200).json({
            success: true,
            period,
            data: growthData,
        });
    } catch (error) {
        console.error("Get User Growth Error:", error);
        res.status(500).json({
            success: false,
            message: "Server error",
        });
    }
};

// ========================================
// TOGGLE BLOCK USER STATUS
// ========================================
exports.toggleBlockUser = async (req, res) => {
    try {
        const user = await User.findById(req.params.id);
        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found",
            });
        }

        user.status = user.status === "Blocked" ? "Active" : "Blocked";
        await user.save();

        res.status(200).json({
            success: true,
            message: `User ${user.status === "Blocked" ? "blocked" : "unblocked"} successfully`,
            user,
        });
    } catch (error) {
        console.error("Toggle Block User Error:", error);
        res.status(500).json({
            success: false,
            message: "Server error",
        });
    }
};

// ========================================
// UPDATE USER DETAILS
// ========================================
exports.updateUser = async (req, res) => {
    try {
        const { id } = req.params;
        const { name, email, phone, status, authProvider, plan } = req.body;

        const user = await User.findById(id);
        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found",
            });
        }

        if (email !== undefined && email !== "" && email !== user.email) {
            const existingEmail = await User.findOne({ email, _id: { $ne: id } });
            if (existingEmail) {
                return res.status(400).json({
                    success: false,
                    message: "Email address is already in use by another account",
                });
            }
            user.email = email;
        } else if (email === "") {
            user.email = undefined;
        }

        if (phone !== undefined && phone !== "" && phone !== user.phone) {
            const existingPhone = await User.findOne({ phone, _id: { $ne: id } });
            if (existingPhone) {
                return res.status(400).json({
                    success: false,
                    message: "Phone number is already in use by another account",
                });
            }
            user.phone = phone;
        }

        if (name !== undefined) {
            user.name = name;
        }

        if (status && ["Active", "Blocked"].includes(status)) {
            user.status = status;
        }

        if (authProvider && ["PHONE", "GOOGLE", "FACEBOOK"].includes(authProvider)) {
            user.authProvider = authProvider;
        }

        // Handle Subscription Plan updates
        if (plan !== undefined) {
            if (!plan || plan === "Free" || plan === "free") {
                await Subscription.updateMany(
                    { user: user._id, status: "active" },
                    { $set: { status: "expired" } }
                );
            } else {
                const planDoc = await Plan.findOne({
                    $or: [
                        { _id: mongoose.isValidObjectId(plan) ? plan : null },
                        { name: plan }
                    ]
                });

                if (planDoc) {
                    await Subscription.updateMany(
                        { user: user._id, status: "active" },
                        { $set: { status: "expired" } }
                    );

                    const startDate = new Date();
                    const endDate = new Date();
                    endDate.setDate(endDate.getDate() + (planDoc.duration || 30));

                    await Subscription.create({
                        user: user._id,
                        plan: planDoc._id,
                        status: "active",
                        amount: 0,
                        currency: "INR",
                        startDate,
                        endDate,
                    });
                }
            }
        }

        await user.save();

        // Fetch plan info to return complete object
        const activeSub = await Subscription.findOne({ user: user._id, status: "active", endDate: { $gte: new Date() } }).sort({ endDate: -1, _id: -1 }).populate("plan");
        const userObj = {
            ...user.toObject(),
            plan: activeSub?.plan?.name ?? null,
            hasActiveSubscription: Boolean(activeSub)
        };

        res.status(200).json({
            success: true,
            message: "User updated successfully",
            user: userObj,
        });

    } catch (error) {
        console.error("Update User Error:", error);
        res.status(500).json({
            success: false,
            message: error.message || "Server error while updating user",
        });
    }
};

