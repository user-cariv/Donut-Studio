using System;

namespace DonutBlocker.Services;

/// <summary>A small list that ships inside the app so protection works before any list is downloaded.</summary>
public static class BuiltIn
{
    public static readonly string[] Domains = (
        "ads-api.twitter.com ads.roku.com ads.inmobi.com adroll.com adskeeper.co.uk adivery.com " +
        "adzerk.net bidvertiser.com bidmachine.io buysellads.com carbonads.net clickadu.com " +
        "clickaine.com doubleverify.com e-planning.net ezodn.com exosrv.com hilltopads.net " +
        "hilltopads.com instreamatic.com madserving.com mintegral.com mobfox.com nativeads.com " +
        "onetag-sys.com pub.network push.house richads.com richaudience.com smaato.net sonobi.com " +
        "startappservice.com zeropark.com brightfuturedev.surf desconintl.com bauval.org araplhn.org " +
        "highperformanceformat.com effectivegatecpm.com profitablecpmrate.com topcreativeformat.com " +
        "profitableratecpm.com highrevenuenetwork.com revenuecpmgate.com onclickalgo.com onclckmn.com " +
        "popunder.net d7oc8z3lu6svo.cloudfront.net " +
        "doubleclick.net googlesyndication.com googleadservices.com adservice.google.com 2mdn.net " +
        "pagead2.googlesyndication.com googletagservices.com adnxs.com adsrvr.org advertising.com " +
        "taboola.com outbrain.com criteo.com criteo.net pubmatic.com rubiconproject.com openx.net " +
        "casalemedia.com indexww.com amazon-adsystem.com media.net smartadserver.com adform.net " +
        "bidswitch.net sharethrough.com yieldmo.com triplelift.com 33across.com teads.tv revcontent.com " +
        "mgid.com popads.net popcash.net propellerads.com exoclick.com juicyads.com adcash.com " +
        "adsterra.com onclickads.net adskeeper.com zedo.com serving-sys.com adsafeprotected.com " +
        "moatads.com innovid.com spotxchange.com springserve.com lijit.com contextweb.com yieldlab.net " +
        "gumgum.com adcolony.com applovin.com unityads.unity3d.com vungle.com chartboost.com " +
        "inmobi.com mopub.com ads.mopub.com startapp.com supersonicads.com ironsrc.com fyber.com " +
        "tapjoy.com admob.com ad.doubleclick.net googleads.g.doubleclick.net " +
        "google-analytics.com analytics.google.com scorecardresearch.com quantserve.com hotjar.com " +
        "hotjar.io mouseflow.com fullstory.com crazyegg.com mixpanel.com analytics.twitter.com " +
        "ads-twitter.com analytics.tiktok.com ads.tiktok.com px.ads.linkedin.com snap.licdn.com " +
        "bat.bing.com clarity.ms mc.yandex.ru chartbeat.com chartbeat.net bluekai.com demdex.net " +
        "omtrdc.net everesttech.net krxd.net pippio.com rlcdn.com tapad.com id5-sync.com " +
        "app-measurement.com appsflyer.com kochava.com singular.net " +
        "flurry.com crashlytics.com ads.yahoo.com adtech.com advertising.yahoo.com " +
        "ads.facebook.com pixel.facebook.com an.facebook.com ads.linkedin.com ads.pinterest.com " +
        "ads.reddit.com events.reddit.com ads.youtube.com " +
        "smartclip.net adition.com adition.de adscale.de adtelligent.com improvedigital.com " +
        "advertising.com adblade.com adbrite.com adbutler.com adgear.com adgrx.com admixer.net " +
        "adsymptotic.com adtechus.com bannerflow.com bidtheatre.com btrll.com conversantmedia.com " +
        "districtm.io emxdgt.com eyeota.net getclicky.com gwallet.com liadm.com mathtag.com " +
        "mookie1.com nexac.com nr-data.net outbrainimg.com pswec.com sitescout.com " +
        "sovrn.com tribalfusion.com turn.com undertone.com yldbt.com zemanta.com " +
        "effectivecpmgate.com profitabledisplaynetwork.com highcpmgate.com highcpmrevenuegate.com " +
        "topcpmgate.com effectiveperformanceformat.com onclickmax.com onclickpredictiv.com " +
        "onclickperformance.com popmyads.com popundertotal.com admaven.com ad-maven.com " +
        "monetag.com alwingulla.com acscdn.com magsrv.com realsrv.com tsyndicate.com " +
        "trafficjunky.net trafficjunky.com trafficstars.com plugrush.com ero-advertising.com " +
        "adxpansion.com richpush.co evadav.com galaksion.com kadam.net yllix.com pushwelcome.com " +
        "a-ads.com bitmedia.io coinzilla.com cpmstar.com coinhive.com coin-hive.com jsecoin.com " +
        "cryptoloot.pro crypto-loot.com authedmine.com webminepool.com minr.pw papoto.com " +
        "adrunnr.com adspyglass.com ad-stir.com dable.io exdynsrv.com pemsrv.com oclasrv.com " +
        "onmarshtompor.com upgulpinon.com gloaphoo.net wpushsdk.com notix.io inpagepush.com " +
        "notifpush.com pushflow.net pushme.io pushub.net pushwhy.com redpush.biz smartpush.net " +
        "megapush.com daopush.com propellerclick.com deloton.com histats.com betgorebysson.club " +
        "myavlive.com xlivrdr.com twinrdsrv.com twinrdsyte.com btloader.com getadmiral.com " +
        "admiral.com blockadblock.com fuckadblock.com adscore.com ad-score.com " +
        "ezoic.net ezojs.com ezocdn.com mediavine.com adthrive.com raptive.com nitropay.com " +
        "playwire.com freestar.com snigelweb.com venatusmedia.com primis.tech aniview.com " +
        "connatix.com jwpltx.com kargo.com seedtag.com dianomi.com zergnet.com nativery.com " +
        "ligatus.com plista.com taboolasyndication.com imasdk.googleapis.com " +
        "fundingchoicesmessages.google.com app-measurement.com branch.io adjust.com " +
        "amplitude.com segment.io segment.com heapanalytics.com kissmetrics.com inspectlet.com " +
        "smartlook.com logrocket.io logrocket.com luckyorange.com sessioncam.com " +
        "contentsquare.net optimizely.com vwo.com fpjs.io fpcdn.io lotame.com crwdcntrl.net " +
        "agkn.com exelator.com narrative.io liveramp.com sharedid.org permutive.com piano.io " +
        "tinypass.com skimresources.com skimlinks.com viglink.com tealiumiq.com tiqcdn.com " +
        "statcounter.com histats.com chaturbate.com stripchat.com bongacams.com livejasmin.com " +
        "actonservice.com fathomdns.com intent.ai non.io t2o.co voodoo-ads.io 2o7.net eulerian.net " +
        "pardot.com at-o.net dnsdelegation.io storetail.io keyade.com wizaly.com commander1.com " +
        "tagcommander.com webtrekk.net wt-eu02.net adobedc.net kameleoon.eu kameleoon.io otm-r.com " +
        "r42tag.com trkn.us udmserve.net xg4ken.com"
    ).Split(' ', StringSplitOptions.RemoveEmptyEntries);
}
