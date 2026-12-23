const IncomingWebhook = require('@slack/client').IncomingWebhook;
const AWS = require('aws-sdk');
const mlbApi = require("./mlb-api");

var MlbMonitor = function () {};

MlbMonitor.checkForChanges = async function() {
    // Pick up the settings from env
    const s3AccessKeyID = process.env.S3ACCESSKEYID;
    const s3SecretAccessKey = process.env.S3SECRETACCESSKEY;
    const s3DataBucket = process.env.S3DATABUCKET;
    const s3DataFile = process.env.S3DATAFILE;
    const slackWebHook = new IncomingWebhook(process.env.SLACK_WEBHOOK_URL);
    const team = process.env.TEAM;

    // Set the AWS config
    const awsConfig = {
        accessKeyId: s3AccessKeyID,
        secretAccessKey: s3SecretAccessKey
    }
    AWS.config.update(awsConfig);
    const s3Client = new AWS.S3();

    const params = {
        Bucket: s3DataBucket,
        Key: s3DataFile
    };

    let lastID = "";
    let data;
    try {
        data = await s3Client.getObject(params).promise();
    } catch (error) {
        console.log("Error fetching data file from S3: " + error);
        // No data file so start without a saved ID.
    }
    if (data) {
        const buffer = Buffer.from(data.Body);
        const json = buffer.toString("utf8");
        const dataFile = JSON.parse(json);
        lastID = dataFile.id;
    }

    console.log("Last ID: " + lastID);
    let gameDetails;
    try {
        gameDetails = await mlbApi.findCondensedGameFromYouTube(team.toLowerCase());
    } catch (error) {
        console.log("Error: " + error);
        throw new Error("Error finding condensed game");
    }

    const responseData = gameDetails == null ? {} : gameDetails;
    console.log("Results: " + JSON.stringify(responseData));
    if (!responseData.title || !responseData.id || !responseData.url || responseData.id === lastID) {
        return "No updates";
    }

    // Wait for Slack before the async Lambda handler completes.
    const message = responseData.title + "\n" + responseData.url;
    try {
        const result = await slackWebHook.send(message);
        console.log('Message sent: ', result);
    } catch (error) {
        // Preserve the existing behavior of logging Slack errors and saving.
        console.log('Error:', error);
    }

    try {
        await s3Client.putObject({
            Bucket: s3DataBucket,
            Key: s3DataFile,
            ACL: 'private',
            ContentType: 'application/json',
            Body: JSON.stringify(responseData)
        }).promise();
        return "Updated";
    } catch (error) {
        return "Updated but not saved";
    }
};

module.exports = MlbMonitor;
