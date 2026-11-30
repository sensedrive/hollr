import Foundation
import VoiceAudioEngine

// hollr-voice: microphone with echo cancellation, speech output and the local model for the desktop app's voice
// conversation (docs/live-local/SPEC.md §10.2). Commands come as JSON lines on stdin (`m`), events go out as JSON
// lines on stdout (`ev`). Commands with an `id` get exactly one `{"ev":"result","id",…}` – `value` or `error`.
//
//   start{id} · stop · play{tag,pcm} · flush · duck{on} · played{id,tag}             audio
//   available{id} · respond{id,req} · turnComplete{id,text,lang} · narrate{id,step,lang}
//   summarize{id,answer,len,lang} · toolResult{id,result|error}                       model
//   events: mic{pcm} (16 kHz s16, 20 ms) · tool{id,req,name,args} · error{msg}
//
// stdin closing (the app quit or crashed) ends the helper.

let audio = VoiceAudioEngine(onFailure: Wire.error)
let brain = BrainHost()

func handle(_ msg: [String: Any]) {
    let id = msg["id"] as? Int
    switch msg["m"] as? String {
    case "start":
        do {
            try audio.start { frame in Wire.send(["ev": "mic", "pcm": Wire.pcm(frame)]) }
            if let id { Wire.reply(id, nil) }
            brain.prewarm()
        } catch {
            if let id { Wire.fail(id, error) }
        }
    case "stop":
        audio.stop()
    case "play":
        guard let tag = msg["tag"] as? UInt64, let pcm = (msg["pcm"] as? String).flatMap(Wire.samples) else {
            return Wire.error("play: tag and pcm required")
        }
        audio.enqueue(pcm, tag: tag)
    case "flush":
        audio.flush()
    case "duck":
        audio.setDucked(msg["on"] as? Bool ?? false)
    case "played":
        guard let id, let tag = msg["tag"] as? UInt64 else { return Wire.error("played: id and tag required") }
        Wire.reply(id, audio.playedSamples(tag: tag))
    case "available", "respond", "turnComplete", "narrate", "summarize", "toolResult":
        brain.handle(msg)
    case let other:
        Wire.error("unknown command \(other ?? "–")")
    }
}

// commands are read on their own thread and handled in order; the model's calls run as tasks (BrainHost)
Thread {
    while let line = readLine(strippingNewline: true) {
        guard !line.isEmpty else { continue }
        guard let data = line.data(using: .utf8),
              let msg = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
        else {
            Wire.error("not a JSON object: \(line.prefix(80))")
            continue
        }
        handle(msg)
    }
    audio.stop()
    exit(0)
}.start()

dispatchMain()
