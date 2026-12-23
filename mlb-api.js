const request = require("request");
const xml2js = require('xml2js');

var MlbAPI = function () {};

MlbAPI.findCondensedGameFromYouTube = async function (teamName) {
    const channelID = 'UCoLrcjPV5PbUrUyXq5mjc_A';
    const url = 'https://www.youtube.com/feeds/videos.xml?channel_id=' + channelID;

    // Fetch the RSS feed from url.
    const body = await new Promise((resolve, reject) => {
        request(
            {
                uri: url,
                method: "GET",
                timeout: 5000,
                followRedirect: false
            },
            function(error, response, body) {
                if (error) {
                    reject(error);
                    return;
                }
                resolve(body);
            }
        );
    });

    const result = await xml2js.parseStringPromise(body);

    // Find the first video that matches the team name.
    const entries = result.feed.entry || [];

    for (const entry of entries) {
        const title = entry.title[0];
        const videoUrl = entry.link[0].$.href;
        const id = entry.id[0];

        if (title.toLowerCase().includes(teamName.toLowerCase()) && title.toLowerCase().includes("mlb") && title.toLowerCase().includes("game highlights")) {
            return {
                title: title,
                url: videoUrl,
                id: id
            };
        }
    }

    return null;
};

module.exports = MlbAPI;
