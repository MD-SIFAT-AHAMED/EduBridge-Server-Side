const express = require("express");
const cors = require("cors");
require("dotenv").config();
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");

const app = express();
const port = process.env.PORT || 5000;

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
    await client.connect();

    const db = client.db("edubridge");
    const usersCollection = db.collection("users");
    const teachersCollection = db.collection("teachers");

    // All user ralated routes

    // show user info
    app.get("/users/info/:email", async (req, res) => {
      const email = req.params.email;
      const user = await usersCollection.findOne({ email });
      res.send(user);
    });

    // Get users with optional search
    app.get("/users", async (req, res) => {
      const search = req.query.search || "";
      const query = {
        $or: [
          { name: { $regex: search, $options: "i" } },
          { email: { $regex: search, $options: "i" } },
        ],
      };
      const users = await usersCollection.find(query).toArray();
      res.send(users);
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
    app.patch("/users/make-admin/:id", async (req, res) => {
      const id = req.params.id;
      const result = await usersCollection.updateOne(
        { _id: new ObjectId(id) },
        { $set: { role: "admin" } }
      );
      res.send(result);
    });

    // All teacher realated routes

    // All pending teacher show
    app.get("/teacher-requests", async (req, res) => {
      const teachers = await teachersCollection
        .find({ status: "pending" })
        .toArray();
      res.send(teachers);
    });

    // All teacher current status
    app.get("/teacher/status/:email", async (req, res) => {
      try {
        const email = req.params.email;

        const teacher = await teachersCollection.findOne({ email: email });

        if (!teacher) {
          return res.send({ status: null });
        }

        res.send({ status: teacher.status || null });
      } catch (error) {
        console.error("Error fetching user status:", error);
        res.status(500).send({ message: "Server Error" });
      }
    });

    // Teacher request
    app.post("/teacher-requrests", async (req, res) => {
      try {
        const data = req.body;
        const result = await teachersCollection.insertOne(data);
        res.send({ success: true, insertedId: result.insertedId });
      } catch (error) {
        res.status(500).send({ success: false, message: "Server error " });
      }
    });

    // Teacher status update when user resubmit from
    app.patch("/teacher/status/:email", async (req, res) => {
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
        console.error("Status update error:", error);
        res.status(500).send({ success: false, message: "Server error" });
      }
    });

    // Send a ping to confirm a successful connection
    await client.db("admin").command({ ping: 1 });
    console.log(
      "Pinged your deployment. You successfully connected to MongoDB!"
    );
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
