// Well-known sites that scammers copy with a letter or two changed (githut.io, gooogle.com, disc0rd.com).
// Quick search warns when a typed address is one or two letters away from one of these. By NOAM2509_S
'use strict';
const KNOWN_SITES = [
  // code and developers
  'github.io', 'github.com', 'githubusercontent.com', 'gitlab.com', 'bitbucket.org', 'stackoverflow.com', 'npmjs.com', 'pypi.org',
  'docker.com', 'vercel.app', 'vercel.com', 'netlify.app', 'netlify.com', 'heroku.com', 'cloudflare.com', 'pages.dev', 'workers.dev',
  'codepen.io', 'replit.com', 'jsfiddle.net', 'sourceforge.net', 'jetbrains.com', 'visualstudio.com', 'rust-lang.org', 'python.org',
  'nodejs.org', 'oracle.com', 'java.com', 'tauri.app', 'electronjs.org', 'mozilla.org', 'firefox.com', 'w3schools.com', 'leetcode.com',
  // search, mail, cloud
  'google.com', 'google.co.il', 'gmail.com', 'googleusercontent.com', 'bing.com', 'yahoo.com', 'duckduckgo.com', 'yandex.com', 'baidu.com',
  'outlook.com', 'hotmail.com', 'live.com', 'office.com', 'microsoft.com', 'microsoftonline.com', 'windows.com', 'skype.com',
  'onedrive.com', 'sharepoint.com', 'azure.com', 'icloud.com', 'apple.com', 'proton.me', 'protonmail.com', 'zoho.com', 'aol.com',
  'dropbox.com', 'box.com', 'mega.nz', 'mediafire.com', 'wetransfer.com', 'drive.google.com', 'docs.google.com', 'notion.so', 'evernote.com',
  'zoom.us', 'teams.microsoft.com', 'webex.com', 'slack.com', 'trello.com', 'atlassian.com', 'asana.com', 'monday.com', 'canva.com', 'figma.com',
  'adobe.com', 'autodesk.com', 'grammarly.com', 'deepl.com', 'translate.google.com',
  // AI
  'openai.com', 'chatgpt.com', 'claude.ai', 'anthropic.com', 'gemini.google.com', 'perplexity.ai', 'copilot.microsoft.com', 'midjourney.com',
  'huggingface.co', 'character.ai', 'poe.com', 'deepseek.com', 'mistral.ai', 'x.ai', 'grok.com',
  // social and chat
  'facebook.com', 'messenger.com', 'instagram.com', 'threads.net', 'whatsapp.com', 'web.whatsapp.com', 'telegram.org', 'web.telegram.org',
  'signal.org', 'discord.com', 'discord.gg', 'discordapp.com', 'twitter.com', 'x.com', 'tiktok.com', 'snapchat.com', 'reddit.com',
  'pinterest.com', 'linkedin.com', 'tumblr.com', 'quora.com', 'medium.com', 'substack.com', 'bsky.app', 'mastodon.social', 'vk.com',
  'line.me', 'wechat.com', 'viber.com', 'kick.com', 'twitch.tv', 'youtube.com', 'youtu.be', 'vimeo.com', 'dailymotion.com', 'rumble.com',
  'patreon.com', 'onlyfans.com', 'linktr.ee', 'imgur.com', 'giphy.com', 'flickr.com', 'deviantart.com', 'artstation.com', 'behance.net',
  // games and launchers
  'steampowered.com', 'steamcommunity.com', 'store.steampowered.com', 'help.steampowered.com', 'epicgames.com', 'unrealengine.com',
  'ea.com', 'origin.com', 'ubisoft.com', 'ubi.com', 'battle.net', 'blizzard.com', 'activision.com', 'callofduty.com', 'riotgames.com',
  'leagueoflegends.com', 'playvalorant.com', 'roblox.com', 'minecraft.net', 'mojang.com', 'xbox.com', 'playstation.com', 'nintendo.com',
  'gog.com', 'itch.io', 'humblebundle.com', 'g2a.com', 'kinguin.net', 'eneba.com', 'instant-gaming.com', 'fanatical.com', 'greenmangaming.com',
  'curseforge.com', 'modrinth.com', 'planetminecraft.com', 'hypixel.net', 'lunarclient.com', 'badlion.net', 'feather.gg', 'optifine.net',
  'fabricmc.net', 'neoforged.net', 'minecraftforge.net', 'papermc.io', 'spigotmc.org', 'bukkit.org', 'namemc.com', 'nexusmods.com',
  'faceit.com', 'csgoroll.com', 'skinport.com', 'buff.163.com', 'dmarket.com', 'steamdb.info', 'speedrun.com', 'chess.com', 'lichess.org',
  'fortnite.com', 'pubg.com', 'valvesoftware.com', 'dota2.com', 'counter-strike.net', 'genshin.hoyoverse.com', 'hoyoverse.com',
  'rockstargames.com', 'bethesda.net', 'square-enix.com', 'bandainamcoent.com', 'sega.com', 'medal.tv', 'overwolf.com', 'tracker.gg',
  // shopping
  'amazon.com', 'amazon.co.uk', 'amazon.de', 'ebay.com', 'aliexpress.com', 'alibaba.com', 'temu.com', 'shein.com', 'wish.com', 'etsy.com',
  'walmart.com', 'target.com', 'bestbuy.com', 'costco.com', 'ikea.com', 'newegg.com', 'shopify.com', 'zara.com', 'nike.com', 'adidas.com',
  'asos.com', 'booking.com', 'airbnb.com', 'expedia.com', 'tripadvisor.com', 'agoda.com', 'skyscanner.net', 'uber.com', 'wolt.com',
  'doordash.com', 'ubereats.com', 'just-eat.com', 'ksp.co.il', 'ivory.co.il', 'bug.co.il', 'zap.co.il', 'yad2.co.il', 'terminalx.com',
  // money, banks, crypto
  'paypal.com', 'paypal.me', 'stripe.com', 'wise.com', 'revolut.com', 'payoneer.com', 'skrill.com', 'venmo.com', 'cash.app', 'zelle.com',
  'visa.com', 'mastercard.com', 'americanexpress.com', 'chase.com', 'bankofamerica.com', 'wellsfargo.com', 'citi.com', 'hsbc.com',
  'barclays.co.uk', 'santander.com', 'ing.com', 'n26.com', 'klarna.com', 'afterpay.com',
  'binance.com', 'coinbase.com', 'kraken.com', 'bybit.com', 'okx.com', 'kucoin.com', 'crypto.com', 'gemini.com', 'bitfinex.com',
  'bitstamp.net', 'blockchain.com', 'metamask.io', 'phantom.app', 'trustwallet.com', 'ledger.com', 'trezor.io', 'exodus.com',
  'uniswap.org', 'opensea.io', 'etherscan.io', 'coinmarketcap.com', 'coingecko.com', 'tradingview.com', 'etoro.com', 'robinhood.com',
  'interactivebrokers.com', 'plus500.com',
  // Israel: banks, payments, government, news
  'bankhapoalim.co.il', 'leumi.co.il', 'discountbank.co.il', 'mizrahi-tefahot.co.il', 'fibi.co.il', 'bankjerusalem.co.il', 'mercantile.co.il',
  'bankmassad.co.il', 'pepper.co.il', 'onezerobank.com', 'isracard.co.il', 'max.co.il', 'cal-online.co.il', 'americanexpress.co.il',
  'bitpay.co.il', 'paybox.co.il', 'gov.il', 'israelpost.co.il', 'misim.gov.il', 'btl.gov.il', 'clalit.co.il', 'maccabi4u.co.il',
  'meuhedet.co.il', 'leumit.co.il', 'ynet.co.il', 'walla.co.il', 'mako.co.il', 'haaretz.co.il', 'maariv.co.il', 'kan.org.il',
  'n12.co.il', 'calcalist.co.il', 'globes.co.il', 'themarker.com', 'one.co.il', 'sport5.co.il', 'bezeq.co.il', 'partner.co.il',
  'cellcom.co.il', 'pelephone.co.il', 'hot.net.il', 'yes.co.il', 'golantelecom.co.il', 'rami-levy.co.il', 'shufersal.co.il',
  'elal.com', 'rail.co.il', 'moovitapp.com', 'gett.com', 'tau.ac.il', 'huji.ac.il', 'technion.ac.il', 'mashov.info', 'webtop.co.il',
  // streaming and music
  'netflix.com', 'disneyplus.com', 'hulu.com', 'max.com', 'hbomax.com', 'primevideo.com', 'paramountplus.com', 'peacocktv.com',
  'crunchyroll.com', 'spotify.com', 'open.spotify.com', 'music.apple.com', 'soundcloud.com', 'deezer.com', 'tidal.com', 'pandora.com',
  'audible.com', 'shazam.com', 'imdb.com', 'letterboxd.com', 'myanimelist.net',
  // news, info, tools
  'wikipedia.org', 'wikimedia.org', 'archive.org', 'bbc.com', 'bbc.co.uk', 'cnn.com', 'nytimes.com', 'theguardian.com', 'reuters.com',
  'apnews.com', 'bloomberg.com', 'forbes.com', 'wsj.com', 'foxnews.com', 'nbcnews.com', 'washingtonpost.com', 'weather.com',
  'speedtest.net', 'fast.com', 'whatismyipaddress.com', 'virustotal.com', 'haveibeenpwned.com', 'malwarebytes.com', 'norton.com',
  'mcafee.com', 'kaspersky.com', 'avast.com', 'avg.com', 'bitdefender.com', 'eset.com', 'nordvpn.com', 'expressvpn.com', 'surfshark.com',
  'protonvpn.com', 'mullvad.net', '1password.com', 'lastpass.com', 'bitwarden.com', 'dashlane.com', 'authy.com',
  'nvidia.com', 'amd.com', 'intel.com', 'dell.com', 'hp.com', 'lenovo.com', 'asus.com', 'msi.com', 'acer.com', 'samsung.com', 'lg.com',
  'logitech.com', 'logitechg.com', 'razer.com', 'corsair.com', 'steelseries.com', 'hyperx.com', 'gloriousgaming.com', 'signalrgb.com',
  'openrgb.org', 'obsproject.com', 'streamlabs.com', 'videolan.org', '7-zip.org', 'rarlab.com', 'win-rar.com', 'ninite.com',
  'chocolatey.org', 'winget.run', 'alternativeto.net', 'producthunt.com', 'cnet.com', 'techradar.com', 'theverge.com', 'pcgamer.com',
  'ign.com', 'gamespot.com', 'polygon.com', 'kotaku.com', 'eurogamer.net', 'tomshardware.com', 'howtogeek.com',
];
