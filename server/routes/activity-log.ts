import { Router } from "express";
import { ActivityLogModel } from "../models/ActivityLog";

const router = Router();

// Get activity logs with filtering, search, and pagination
router.get("/", async (req, res) => {
  try {
    const {
      page = "1",
      limit = "50",
      search = "",
      userId,
      action,
      entityType,
      startDate,
      endDate,
    } = req.query;

    const pageNum = parseInt(page as string);
    const limitNum = parseInt(limit as string);
    const skip = (pageNum - 1) * limitNum;

    // Build filter query
    const filter: any = {};

    // Search filter (searches username, action, details)
    if (search) {
      filter.$or = [
        { username: { $regex: search, $options: "i" } },
        { action: { $regex: search, $options: "i" } },
        { details: { $regex: search, $options: "i" } },
        { entityName: { $regex: search, $options: "i" } },
      ];
    }

    // User filter
    if (userId) {
      filter.userId = userId;
    }

    // Action filter
    if (action) {
      filter.action = action;
    }

    // Entity type filter
    if (entityType) {
      filter.entityType = entityType;
    }

    // Date range filter
    if (startDate || endDate) {
      filter.timestamp = {};
      if (startDate) {
        filter.timestamp.$gte = new Date(startDate as string);
      }
      if (endDate) {
        filter.timestamp.$lte = new Date(endDate as string);
      }
    }

    // Get total count for pagination
    const total = await ActivityLogModel.countDocuments(filter);

    // Get logs with pagination
    const logs = await ActivityLogModel.find(filter)
      .sort({ timestamp: -1 }) // Newest first
      .skip(skip)
      .limit(limitNum);

    res.json({
      success: true,
      data: {
        logs,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total,
          pages: Math.ceil(total / limitNum),
        },
      },
    });
  } catch (error: any) {
    console.error("Get activity logs error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to fetch activity logs" });
  }
});

// Get activity log statistics
router.get("/stats", async (req, res) => {
  try {
    const total = await ActivityLogModel.countDocuments();
    
    // Get action type counts
    const actionCounts = await ActivityLogModel.aggregate([
      { $group: { _id: "$action", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 10 },
    ]);

    // Get user activity counts
    const userCounts = await ActivityLogModel.aggregate([
      { $group: { _id: "$username", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 10 },
    ]);

    // Get recent activity (last 24 hours)
    const last24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const recentCount = await ActivityLogModel.countDocuments({
      timestamp: { $gte: last24h },
    });

    res.json({
      success: true,
      data: {
        total,
        recentCount,
        actionCounts,
        userCounts,
      },
    });
  } catch (error: any) {
    console.error("Get activity log stats error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to fetch stats" });
  }
});

export default router;
