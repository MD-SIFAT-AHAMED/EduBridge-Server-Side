const express = require("express");
const cors = require("cors");
require("dotenv").config();
const admin = require("firebase-admin");
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");
const jwt = require("jsonwebtoken");

const app = express();
const port = process.env.PORT || 5000;

// firebaseAdmin.js
// const decodedKey = Buffer.from(
//   process.env.ADMIN_SERVICE_KEY,
//   "base64"
// ).toString("utf-8");
// const serviceAccount = JSON.parse(decodedKey);
// admin.initializeApp({
//   credential: admin.credential.cert(serviceAccount),
// });

// Stripe payment secret key
const stripe = require("stripe")(process.env.STRIPE_SECRET_KEY);

// Middleware
app.use(cors());
app.use(express.json());

const uri = `mongodb+srv://${process.env.USER_NAME}:${process.env.USER_PASSWORD}@cluster0.vqdclbo.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0`;

// MongoDB Setup

const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

async function run() {
  try {
    // await client.connect();

    const db = client.db("edubridge");
    const usersCollection = db.collection("users");
    const teachersCollection = db.collection("teachers");
    const classesCollection = db.collection("classes");
    const paymentCollection = db.collection("payments");
    const enrollCollection = db.collection("enroll");
    const assignmentsCollection = db.collection("assignments");
    const submissionsCollection = db.collection("submissions");
    const feedbackCollection = db.collection("feedbacks");

    // Custom middlewares

    const verifyToken = async (req, res, next) => {
      const authHeader = req.headers.authorization;

      if (!authHeader?.startsWith("Bearer ")) {
        return res.status(401).send({ error: "Unauthorized access" });
      }

      const token = authHeader.split(" ")[1];
      // Verify token
      try {
        const decoded = await jwt.verify(token, process.env.JWT_ACCESS_SECRET);
        req.decoded = decoded; // decoded.email, uid etc.
        next();
      } catch (err) {
        res.status(401).send({ error: "Invalid Token" });
      }
    };

    // Todo

    // const varifyEmailToken = async (req, res, next) => {
    //   const email = req.query.email || req.body.email || req.params.email;

    //   if (email !== req.decoded.email) {
    //     return res.status(403).send({ message: "Forbidden Access" });
    //   }
    //   next();
    // };

    const verifyAdmin = async (req, res, next) => {
      const email = req.decoded.email;
      const user = await usersCollection.findOne({ email });
      if (!user || user.role !== "admin") {
        return res.status(403).send({ message: "Forbidden Access" });
      }
      next();
    };

    const verifyTeacher = async (req, res, next) => {
      const email = req.decoded.email;
      const user = await usersCollection.findOne({ email });
      if (!user || user.role !== "teacher") {
        return res.status(403).send({ message: "Forbidden Access" });
      }
      next();
    };

    const verifyAdminOrTeacher = async (req, res, next) => {
      const email = req.decoded.email;
      const user = await usersCollection.findOne({ email });

      if (!user || (user.role !== "admin" && user.role !== "teacher")) {
        return res.status(403).send({ message: "Forbidden Access" });
      }

      next();
    };

    // Jwt token related api
    app.post("/jwt", async (req, res) => {
      const { email } = req.body;

      const user = { email };
      const token = jwt.sign(user, process.env.JWT_ACCESS_SECRET, {
        expiresIn: "7d",
      });
      res.send({ token });
    });

    //Todo All user ralated routes

    // show user info
    app.get("/users/info/:email", async (req, res) => {
      const email = req.params.email;
      const user = await usersCollection.findOne({ email });
      // console.log("user role", user);
      res.send(user);
    });

    // Get users with optional search
    app.get("/users", verifyToken, verifyAdmin, async (req, res) => {
      const search = req.query.search || "";
      const page = parseInt(req.query.page) || 1;
      const limit = parseInt(req.query.limit) || 1000;
      const skip = (page - 1) * limit;
      const query = {
        $or: [
          { name: { $regex: search, $options: "i" } },
          { email: { $regex: search, $options: "i" } },
        ],
      };
      const total = await usersCollection.countDocuments(query);
      const users = await usersCollection
        .find(query)
        .skip(skip)
        .limit(limit)
        .toArray();
      res.send({ total, users });
    });

    // User info save from Db
    app.post("/users", async (req, res) => {
      const user = req.body;
      const query = { email: user.email };

      const existingUser = await usersCollection.findOne(query);
      if (existingUser) {
        return res.send({ message: "User already exists", inserted: false });
      }

      const result = await usersCollection.insertOne(user);
      res.send({ message: "User saved", inserted: true, result });
    });

    // Promote user to admin
    app.patch(
      "/users/make-admin/:id",
      verifyToken,
      verifyAdmin,
      async (req, res) => {
        const id = req.params.id;
        const result = await usersCollection.updateOne(
          { _id: new ObjectId(id) },
          { $set: { role: "admin" } }
        );
        res.send(result);
      }
    );

    //Todo All teacher realated routes

    // All pending teacher show
    app.get("/teacher-requests", verifyToken, verifyAdmin, async (req, res) => {
      const page = parseInt(req.query.page) || 1;
      const limit = parseInt(req.query.limit) || 1000;
      const skip = (page - 1) * limit;
      const total = await teachersCollection.countDocuments({
        status: "pending",
      });
      const teachers = await teachersCollection
        .find({ status: "pending" })
        .skip(skip)
        .limit(limit)
        .toArray();
      res.send({ total, teachers });
    });

    // All teacher current status
    app.get("/teacher/status/:email", verifyToken, async (req, res) => {
      try {
        const email = req.params.email;

        const teacher = await teachersCollection.findOne({ email: email });

        if (!teacher) {
          return res.send({ status: null });
        }

        res.send({ status: teacher.status || null });
      } catch (error) {
        res.status(500).send({ message: "Server Error" });
      }
    });

    // Teacher request
    app.post("/teacher-requrests", verifyToken, async (req, res) => {
      try {
        const data = req.body;
        const result = await teachersCollection.insertOne(data);
        res.send({ success: true, insertedId: result.insertedId });
      } catch (error) {
        res.status(500).send({ success: false, message: "Server error " });
      }
    });

    // Teacher status update when user resubmit from
    app.patch("/teacher/status/:email", verifyToken, async (req, res) => {
      try {
        const email = req.params.email;
        const { status } = req.body;

        if (status === "teacher") {
          const userRoleUpdate = await usersCollection.updateOne(
            { email },
            { $set: { role: "teacher" } }
          );
        }

        const result = await teachersCollection.updateOne(
          { email },
          { $set: { status: status } }
        );

        if (result.modifiedCount > 0) {
          return res.send({ success: true, message: "Status updated" });
        } else {
          return res.send({ success: false, message: "No change made" });
        }
      } catch (error) {
        res.status(500).send({ success: false, message: "Server error" });
      }
    });

    // Todo Classes related all route

    // Show all popular classes
    app.get("/popular-classes", async (req, res) => {
      const popular = await classesCollection
        .find({ status: "approved" })
        .sort({ totalEnrolled: -1 }) // descending
        .limit(6)
        .toArray();

      res.send(popular);
    });

    // show All pending and approved class details
    app.get("/classes", verifyToken, verifyAdmin, async (req, res) => {
      try {
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 1000;
        const skip = (page - 1) * limit;

        const status = ["pending", "approved"];
        const total = await classesCollection.countDocuments({
          status: { $in: status },
        });

        const classes = await classesCollection
          .find({ status: { $in: status } })
          .skip(skip)
          .limit(limit)
          .toArray();
        res.send({ total, classes });
      } catch (error) {
        res.status(500).send({ message: "Server error" });
      }
    });

    // show all classes Public
    app.get("/classes/approved", async (req, res) => {
      const page = parseInt(req.query.page) || 1;
      const limit = parseInt(req.query.limit) || 1000;
      const skip = (page - 1) * limit;
      const total = await classesCollection.countDocuments({
        status: "approved",
      });
      const result = await classesCollection
        .find({ status: "approved" })
        .skip(skip)
        .limit(limit)
        .toArray();
      res.send({ total, result });
    });

    // specific class detials
    app.get("/classes/details/:id", verifyToken, async (req, res) => {
      try {
        const id = req.params.id;
        const result = await classesCollection.findOne({
          _id: new ObjectId(id),
        });
        console.log(result);
        console.log(id);

        if (!result) {
          return res.status(404).send({ message: "Class not found" });
        }

        res.send(result);
      } catch (error) {
        res.status(500).send({ message: "Server error" });
      }
    });

    // Specific user view her classes
    app.get(
      "/classes/teacher/:email",
      verifyToken,
      verifyTeacher,
      async (req, res) => {
        const email = req.params.email;
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 1000;
        const skip = (page - 1) * limit;
        const total = await classesCollection.countDocuments({ email });
        const result = await classesCollection
          .find({ email })
          .skip(skip)
          .limit(limit)
          .toArray();
        res.send({ total, result });
      }
    );

    // Teacher class add
    app.post("/classes", verifyToken, verifyTeacher, async (req, res) => {
      try {
        const newClass = req.body;
        const result = await classesCollection.insertOne(newClass);
        res.send(result);
      } catch (error) {
        res.status(500).send({ message: "Server Error" });
      }
    });

    // Class status update
    app.patch(
      "/classes/status/:id",
      verifyToken,
      verifyAdmin,
      async (req, res) => {
        const id = req.params.id;
        const { status } = req.body;

        const result = await classesCollection.updateOne(
          { _id: new ObjectId(id) },
          { $set: { status: status } }
        );

        res.send(result);
      }
    );

    // class all data update
    app.put("/classes/:id", verifyToken, verifyTeacher, async (req, res) => {
      const id = req.params.id;
      const updatedData = req.body;
      const { title } = updatedData;
      const result = await classesCollection.updateOne(
        { _id: new ObjectId(id) },
        { $set: updatedData }
      );
      await enrollCollection.updateMany(
        { classId: id },
        { $set: { title: title } }
      );
      await paymentCollection.updateMany(
        { classId: id },
        { $set: { classTitle: title } }
      );
      res.send(result);
    });

    //Teacher her class delete
    app.delete("/classes/:id", verifyToken, verifyTeacher, async (req, res) => {
      const id = req.params.id;
      const result = await classesCollection.deleteOne({
        _id: new ObjectId(id),
      });
      res.send(result);
    });

    //Todo Enroll class related route

    // show User specific enroll classes
    app.get("/enroll/classes/:email", verifyToken, async (req, res) => {
      const email = req.params.email;
      const page = parseInt(req.query.page) || 1;
      const limit = parseInt(req.query.limit) || 100;
      const skip = (page - 1) * limit;

      const total = await enrollCollection.countDocuments({ email });

      const enrollData = await enrollCollection
        .find({ email })
        .skip(skip)
        .limit(limit)
        .toArray();
      res.send({ total, enrollData });
    });

    // Enroll classes data store
    app.post("/enroll/classes", verifyToken, async (req, res) => {
      const classData = req.body;
      const classRes = await enrollCollection.insertOne(classData);
      res.send(classRes);
    });

    // Todo Enrollment related route
    // Show this class enroll count
    app.get(
      "/enrollments/class/count/:classId",
      verifyToken,
      verifyAdminOrTeacher,
      async (req, res) => {
        const classId = req.params.classId;
        const enrollCount = await classesCollection.findOne({
          _id: new ObjectId(classId),
        });
        res.send(enrollCount);
      }
    );

    // Todo Assignment related api

    // All Assignment deatils
    app.get("/assignments/:id", verifyToken, async (req, res) => {
      const classId = req.params.id;
      console.log(classId);
      const page = parseInt(req.query.page) || 1;
      const limit = parseInt(req.query.limit) || 100;
      const skip = (page - 1) * limit;
      const totalCount = await assignmentsCollection.countDocuments({
        classId,
      });
      const enroll = await enrollCollection.findOne({ classId });
      const assingmentDeatils = await assignmentsCollection
        .find({ classId })
        .skip(skip)
        .limit(limit)
        .toArray();
      res.send({ totalCount, assingmentDeatils, enroll });
    });

    //Assignment count
    app.get(
      "/assignment/class/count/:id",
      verifyToken,
      verifyAdminOrTeacher,
      async (req, res) => {
        try {
          const classId = req.params.id;

          const query = { classId };

          const count = await assignmentsCollection.countDocuments(query);

          res.send({ count });
        } catch (error) {
          res.status(500).send({ message: "Internal server error" });
        }
      }
    );

    // Assignment create
    app.post(
      "/assignment/create",
      verifyToken,
      verifyTeacher,
      async (req, res) => {
        const assignmentData = req.body;
        const assignRes = await assignmentsCollection.insertOne(assignmentData);
        res.send(assignRes);
      }
    );

    // Todo Assignment submission related routes

    // assignment submission count
    app.get(
      "/assigmnet/submission/count/:id",
      verifyToken,
      verifyAdminOrTeacher,
      async (req, res) => {
        try {
          const classId = req.params.id;
          const query = { classId };
          console.log(query);
          const count = await submissionsCollection.countDocuments(query);
          res.send({ count });
        } catch (err) {
          res.status(500).send({ message: "Internal server error" });
        }
      }
    );

    // assignment submission api
    app.post("/assignment-submission", verifyToken, async (req, res) => {
      try {
        const submissionData = req.body;
        const submisstionRes = await submissionsCollection.insertOne(
          submissionData
        );
        res.send(submisstionRes);
      } catch (err) {
        res.status(500).send({ message: "Internal server error" });
      }
    });

    //Todo Feedback related all routes

    //show all feedback
    app.get("/feedback", async (req, res) => {
      const feedbacks = await feedbackCollection.find().toArray();
      res.send(feedbacks);
    });

    // feedback store
    app.post("/feedback", verifyToken, async (req, res) => {
      try {
        const feedbackData = req.body;
        const feedbackRes = await feedbackCollection.insertOne(feedbackData);
        res.send(feedbackRes);
      } catch (error) {
        res.status(500).send({ message: "Internal server error" });
      }
    });

    // all stats count
    app.get("/stats/overview", async (req, res) => {
      const totalUsers = await usersCollection.estimatedDocumentCount();
      const totalClasses = await classesCollection.estimatedDocumentCount();
      const totalEnrollments = await enrollCollection.estimatedDocumentCount();
      res.send({ totalUsers, totalClasses, totalEnrollments });
    });

    // Todo Payment related all routes

    // user just her payment history show
    app.get("/payments", verifyToken, async (req, res) => {
      const email = req.query.email;
      const page = parseInt(req.query.page) || 1;
      const limit = parseInt(req.query.limit) || 100;
      const skip = (page - 1) * limit;

      const total = await paymentCollection.countDocuments({ email });
      const payments = await paymentCollection
        .find({ email })
        .skip(skip)
        .limit(limit)
        .toArray();
      res.send({ total, payments });
    });

    // payments information store and enroll count update
    app.post("/payments", verifyToken, async (req, res) => {
      try {
        const payment = req.body;
        const result = await paymentCollection.insertOne(payment);

        const updateResult = await classesCollection.updateOne(
          { _id: new ObjectId(payment.classId) },
          { $inc: { totalEnrolled: 1 } }
        );
        res.send({ message: "payment processd and class enrolled" });
      } catch (err) {
        res.status(500).send({ message: "Payment failed" });
      }
    });

    //Payment create-payment-intent
    app.post("/create-payment-intent", verifyToken, async (req, res) => {
      const { price } = req.body;

      const amount = parseInt(price * 100); // convert to cents
      try {
        const paymentIntent = await stripe.paymentIntents.create({
          amount, //in cents
          currency: "usd",
          payment_method_types: ["card"],
        });

        res.send({ clientSecret: paymentIntent.client_secret });
      } catch (error) {
        res.status(500).send({ message: "Payment Intent Error", error });
      }
    });

    // Send a ping to confirm a successful connection
    // await client.db("admin").command({ ping: 1 });
    // console.log(
    //   "Pinged your deployment. You successfully connected to MongoDB!"
    // );
  } finally {
    // Ensures that the client will close when you finish/error
    // await client.close();
  }
}
run().catch(console.dir);

// Root Route
app.get("/", (req, res) => {
  res.send("EduBridge Server is running");
});

app.listen(port, () => {
  console.log(`🚀 Server listening on port ${port}`);
});
