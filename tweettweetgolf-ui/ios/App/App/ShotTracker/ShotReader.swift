import Foundation

/// Turns golf talk ("drive in the right rough, 150 in, bunker, out to 8 feet,
/// two putts") into shots. Plain rules, so it's predictable, testable and runs
/// on any phone. It never makes up a distance.
struct ShotReader {
    struct Hole: Equatable {
        var shots: [Shot] = []
        /// "hole 5 …"
        var number: Int?
        /// "… for a bogey", as strokes.
        var score: Int?
        /// Parts it couldn't make sense of.
        var unread: [String] = []
        var strokes: Int { shots.reduce(shots.count) { $0 + $1.penalty } }
    }

    private var par: Int
    private var shots: [Shot] = []
    /// The current ball has been struck, so whatever comes next is a new spot.
    private var hit = false
    /// The last spot came from the clause being read, so it can still gain details.
    private var fresh = false
    private var done = false
    /// The clause being read has already struck the current ball ("7 iron from 150").
    private var struckHere = false

    /// A whole hole, starting on the tee.
    static func hole(_ text: String, par: Int) -> Hole {
        var reader = ShotReader(par: par)
        reader.shots = [Shot(lie: .tee, described: true)]
        var result = Hole()
        var words = normalize(text)
        if let n = words.take(#"\b(?:on )?(?:hole )(?:number )?(\d+)\b|\b(\d+)(?:st|nd|rd|th) hole\b"#), (1...18).contains(n) { result.number = n }
        result.score = words.takeScore(par: par)
        for clause in clauses(words) where !reader.read(clause) { result.unread.append(clause) }
        let empty = reader.shots.count == 1 && !reader.hit && !reader.done && reader.shots[0].penalty == 0
        result.shots = empty ? [] : reader.shots
        return result
    }

    /// One ball: "150 from the right rough".
    static func shot(_ text: String, par: Int, first: Bool) -> Shot? {
        let words = normalize(text)
        var shot = Shot()
        shot.lie = lie(words)
        if shot.lie == nil, words.has(#"\b(tee|teeing|drive|driver)\b"#) { shot.lie = .tee }
        shot.feet = feet(words)
        shot.yards = shot.feet == nil ? yards(words) : nil
        if shot.lie == nil, shot.feet != nil { shot.lie = .green }
        if shot.lie == nil, first, shot.yards == nil || par == 3, words.has(strike) { shot.lie = .tee }
        return shot.lie == nil && shot.yards == nil && shot.feet == nil ? nil : shot
    }

    // MARK: Reading

    private init(par: Int) { self.par = par }

    private static let strike = #"\b(club|hit|chip|chipped|pitch|pitched|punch|punched|laid up|lay up|layup|knocked|drive|drove|tee shot|approach|(second|third|fourth|fifth|next) shot|flopped|bumped)\b"#
    private static let mishit = #"\b(chunked|duffed|topped|thinned|shanked|bladed|skulled|fatted|chili dipped|blasted|splashed|got out|came out|hacked|whiffed)\b"#
    private static let outcome = #"\b(came up|landed|ended up|went|finished|missed|sliced|hooked|pulled|pushed|flew|short|long|left|right|over|past|just off|bounced|rolled|kicked|still)\b"#

    private mutating func read(_ clause: String) -> Bool {
        if done { return clause.has(#"\b(putt|putts|putted|tap|tapped|made|good|gimme)\b"#) }
        fresh = false
        struckHere = false
        var clause = clause

        // Putting that ends the hole.
        if let n = clause.take(#"\b(\d) ?(?:putts?|putted|jacked|whacked|putter)\b"#), (1...6).contains(n) {
            let lengths = Self.allFeet(clause)
            // "Fringe, two putts": the first one was from the fringe.
            if shots.last?.lie == .fringe, !hit {
                if shots[shots.count - 1].feet == nil { shots[shots.count - 1].feet = lengths.first }
                for _ in 1..<max(n, 1) { shots.append(Shot(lie: .green, described: true)) }
                done = true
                return true
            }
            if shots.last?.lie != .green { shots.append(Shot(lie: .green, described: true)) }
            let first = shots.firstIndex { $0.lie == .green } ?? shots.count - 1
            if let length = lengths.first, shots[first].feet == nil { shots[first].feet = length }
            while shots.filter({ $0.lie == .green }).count < n { shots.append(Shot(lie: .green, described: true)) }
            if n >= 2, lengths.count > 1, shots.indices.contains(first + 1), shots[first + 1].feet == nil { shots[first + 1].feet = lengths[1] }
            done = true
            return true
        }
        if clause.has(#"\b(chipped in|holed out|holed it|pitched in|jarred it|dunked it|hole in 1|ace|aced)\b"#) {
            fill(nil, Self.yards(clause), nil)
            done = true
            return true
        }
        if clause.has(#"\b(tap|tap in|tapped in|tapped it in|kicked in|gimme|made (it|the|that|a|my|from)|made \d+ f|sank|drained|buried|rolled (it|that) in|poured (it|that) in|knocked (it|that) in|cleaned (it|that) up|in the hole|1 putted)\b"#) {
            let length = Self.feet(clause)
            if shots.last?.lie != .green || hit { shots.append(Shot(lie: .green, described: true)) }
            if let length, shots[shots.count - 1].feet == nil { shots[shots.count - 1].feet = length }
            done = true
            return true
        }
        if shots.last?.lie == .green, clause.has(#"\b(missed|lipped|burned|just missed|slid by|lag|lagged)\b"#), !clause.has(#"\bto \d"#), !clause.has(#"\bgreen\b"#) {
            if let length = Self.feet(clause), shots[shots.count - 1].feet == nil { shots[shots.count - 1].feet = length }
            hit = true
            return true
        }

        // Trouble that costs a stroke.
        if clause.has(#"\b(ob|o b|out of bounds|lost (it|the ball|ball|my ball)|lost ball)\b"#) {
            let from = shots[shots.count - 1]
            shots[shots.count - 1].penalty = 1
            // Stroke and distance: hit again from the same place.
            shots.append(Shot(lie: from.lie, yards: from.yards, described: true)); hit = false
            return true
        }
        if clause.has(#"\b(water|pond|lake|creek|hazard|penalty|canyon|ocean|cliff|unplayable)\b"#), !clause.has(#"\b(over|cleared|carried|short of|avoided|near|by) the (water|pond|canyon|hazard)\b"#) {
            if shots[shots.count - 1].penalty == 0, !(shots.count > 1 && !hit && Self.empty(shots[shots.count - 1]) && shots[shots.count - 2].penalty > 0) {
                shots[shots.count - 1].penalty = 1
                shots.append(Shot(described: true)); hit = false
            }
            if let y = Self.yards(clause) { shots[shots.count - 1].yards = y }
            return true
        }
        if clause.has(#"\b(drop|dropped|re teed|reteed|provisional|penalty stroke)\b"#) {
            if let y = Self.yards(clause) { place(nil, y, nil, new: hit) }
            if let l = Self.lie(clause) { shots[shots.count - 1].lie = l }
            return true
        }

        var understood = false
        for part in Self.parts(clause) where read(part.text, part.kind) { understood = true }
        return understood || clause.has(#"^(um|uh|so|ok|okay|well|yeah|and|then|it|that|was|is|i|had|have|about|good|great|bad|nice|pretty|really|terrible|ugly|just|a|the|shot|swing|contact|lie|solid|\s)*$"#)
    }

    private enum Kind { case plain, from, result }

    private mutating func read(_ text: String, _ kind: Kind) -> Bool {
        let lie = Self.lie(text), feet = Self.feet(text)
        var yards = feet == nil ? Self.yards(text) : nil
        let struck = text.has(Self.strike), mishit = text.has(Self.mishit)
        // "Drive 280": how far it went, not how far is left.
        let travelled = yards != nil && text.has(#"\b(drive|drove|carried|carry|driver)\b"#) && !text.has(#"\d+ (?:yards )?(out|in|left|to go|away|from)\b"#)
        if travelled { yards = nil }
        let found = lie != nil || feet != nil || yards != nil

        if kind == .from {
            guard found else { return text.has(#"\btee\b"#) }
            let ball = shots[shots.count - 1]
            let same = (!hit || struckHere) && (ball.lie == .tee ? par == 3 && lie == nil : (lie == nil || ball.lie == nil || ball.lie == lie) && (ball.yards == nil || yards == nil || abs(ball.yards! - yards!) < 15))
            if same { fill(lie, yards, feet) } else { place(lie, yards, feet, new: true) }
            hit = false
            fresh = false
            return true
        }
        if struck {
            // A strike when the last ball was already struck: a shot from somewhere unsaid.
            if hit { shots.append(Shot(described: true)); hit = false }
            // "Wedge 90": how far the shot was.
            if lie == nil, feet == nil, let y = yards, kind == .plain {
                if shots[shots.count - 1].lie == .tee && par != 3 { place(nil, y, nil, new: true) } else { fill(nil, y, nil) }
                hit = true
                return true
            }
        }
        // "Bunker 15 feet": where it went, then the next one.
        if let lie, let feet, lie != .green, lie != .fringe {
            place(lie, nil, nil, new: struck || hit || kind == .result)
            place(.green, nil, feet, new: true)
            fresh = true
            return true
        }
        if found {
            let ball = shots[shots.count - 1]
            if fresh, (lie == nil || ball.lie == nil || (lie == ball.lie)), !(feet != nil && ball.lie != nil && ball.lie != .green && ball.lie != .fringe) {
                fill(lie, yards, feet)
            } else {
                let moved = struck || mishit || hit || kind == .result || text.has(#"\b(came up|landed|ended up|went|finished|laid|short(?! grass))\b"#)
                place(lie, yards, feet, new: moved)
            }
            fresh = true
            return true
        }
        if travelled || struck || mishit { hit = true; struckHere = true; return true }
        // "Missed the green left", "came up short": the ball moved, lie unsaid.
        if text.has(Self.outcome) {
            if shots[shots.count - 1].lie == .tee || hit || text.has(#"\b(green|came up|missed)\b"#) {
                if !(shots.count > 1 && Self.empty(shots[shots.count - 1]) && !hit) { shots.append(Shot(described: true)) }
                hit = false; fresh = true
            }
            return true
        }
        return false
    }

    /// Puts the ball somewhere: details for the current spot if they fit, else a new one.
    private mutating func place(_ lie: Lie?, _ yards: Int?, _ feet: Int?, new: Bool) {
        let ball = shots[shots.count - 1]
        let lie = lie ?? (feet != nil && (new || ball.lie != .fringe) ? .green : nil)
        var fits = !new
        if ball.lie == .tee { fits = fits && par == 3 && lie == nil && yards != nil }
        if lie != nil, ball.lie != nil, ball.lie != .tee { fits = fits && lie == ball.lie && (yards != nil || feet != nil) }
        if lie == .green || lie == .fringe, ball.yards != nil { fits = false }
        if yards != nil, ball.yards != nil || ball.lie == .green { fits = false }
        if feet != nil, ball.feet != nil || (ball.yards != nil) { fits = false }
        if lie == nil, yards == nil, feet == nil { fits = true }
        if fits { fill(lie, yards, feet) } else {
            shots.append(Shot(lie: lie, yards: yards, feet: feet, described: true))
            hit = false
        }
    }

    private mutating func fill(_ lie: Lie?, _ yards: Int?, _ feet: Int?) {
        let i = shots.count - 1
        if shots[i].lie == nil { shots[i].lie = lie ?? (feet != nil ? .green : nil) }
        if shots[i].yards == nil { shots[i].yards = yards }
        if shots[i].feet == nil { shots[i].feet = feet }
    }

    private static func empty(_ s: Shot) -> Bool { s.lie == nil && s.yards == nil && s.feet == nil && s.penalty == 0 }

    // MARK: Words

    private static func lie(_ text: String) -> Lie? {
        if text.has(#"\b(missed the fairway|missed fairway)\b"#) { return .rough }
        if text.has(#"\b(bunker|bunkers|sand|trap|beach)\b"#) { return .bunker }
        if text.has(#"\b(fringe|collar|apron|frog hair)\b"#) { return .fringe }
        if text.has(#"\b(trees?|woods|bushes|jail)\b"#) { return .trees }
        if text.has(#"\b(rough|first cut|thick stuff|hay|fescue)\b"#) { return .rough }
        if text.has(#"\b(fairway|short grass|down the middle|middle|center cut|split it)\b"#), !text.has(#"\bmiddle of the green\b"#) { return .fairway }
        if text.has(#"\b(missed|flew|short of|short|off|over|long of|left of|right of|next to|beside|behind|just off) (of )?(the )?green\b"#) { return nil }
        if text.has(#"\b(green|dance ?floor|putting surface)\b|\bon( in (\d|regulation|reg))?$|\bgir\b"#) { return .green }
        return nil
    }

    private static func allFeet(_ text: String) -> [Int] {
        var all = text.numbers(#"\b(\d+) ?(?:feet|foot|ft|footers?)\b"#)
        all += text.numbers(#"\b(\d+) paces\b"#).map { $0 * 3 }
        if all.isEmpty, text.has(#"\b(inches|inch)\b"#) { all = [1] }
        return all.filter { (1...150).contains($0) }
    }
    private static func feet(_ text: String) -> Int? { allFeet(text).first }

    private static func yards(_ text: String) -> Int? {
        if let y = text.numbers(#"\b(\d+) ?(?:yards?|yds?|yarder)\b"#).first { return (1...700).contains(y) ? y : nil }
        return text.numbers(#"\b(\d{2,3})\b"#).first { (30...650).contains($0) }
    }

    private static func clauses(_ text: String) -> [String] {
        text.replacingOccurrences(of: #"(\d+(?: ?(?:yards?|feet|out|in|left))?) (?=(?:(?:short|long|left|right|front|back) )*(?:fairway|rough|bunker|trap|green|trees|fringe)\b)|(?<=\w) (?=\d ?putts?\b)"#, with: "$1, ", options: .regularExpression)
            .replacingOccurrences(of: #"\s*(?:[,.;!?]|\band then\b|\bthen\b|\band\b|\bbut\b|\bbefore\b|\bfollowed by\b|\bwhich\b)\s*"#, with: "|", options: .regularExpression)
            .split(separator: "|").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
    }

    /// "wedge from 90 to 10 feet" → plain "wedge", from "90", result "10 feet".
    private static func parts(_ clause: String) -> [(text: String, kind: Kind)] {
        let marked = clause
            .replacingOccurrences(of: #"(?<=\w )on (?=the (?:green|fringe|dance ?floor))"#, with: "<r>", options: .regularExpression)
            .replacingOccurrences(of: #"\b(?:out of|out from) (?=the |a )"#, with: "<f>", options: .regularExpression)
            .replacingOccurrences(of: #"\bfrom (?=\D*\d|the |a )"#, with: "<f>", options: .regularExpression)
            .replacingOccurrences(of: #"\b(?:out to|up to|down to|to within|within|into|onto|to) (?=(?:about |around |like |maybe )?\d|the (?:green|fairway|rough|fringe|middle)|a |the )(?!the (?:pin|hole|flag|center|front|back))"#, with: "<r>", options: .regularExpression)
        var result: [(String, Kind)] = [], kind = Kind.plain, rest = Substring(marked)
        while true {
            let next = rest.range(of: #"<[fr]>"#, options: .regularExpression)
            let text = rest[..<(next?.lowerBound ?? rest.endIndex)].trimmingCharacters(in: .whitespaces)
            if !text.isEmpty { result.append((text, kind)) }
            guard let next else { return result }
            kind = rest[next] == "<f>" ? .from : .result
            rest = rest[next.upperBound...]
        }
    }

    static func normalize(_ text: String) -> String {
        var t = text.lowercased().replacingOccurrences(of: "’", with: "'")
        let swaps: [(String, String)] = [
            (#"(\d)'(?!\w)"#, "$1 feet"), (#"'(s|re|ve|d|m|ll)\b"#, " "), (#"n't\b"#, " not"), (#"[-–—/]"#, " "), (#"\n+"#, ", "),
        ]
        for (a, b) in swaps { t = t.replacingOccurrences(of: a, with: b, options: .regularExpression) }
        t = t.replacingOccurrences(of: #"\bbuck (?=\w)"#, with: "one ", options: .regularExpression)
        t = spellNumbers(t)
        for (pattern, plain) in slang { t = t.replacingOccurrences(of: #"\b(?:"# + pattern + #")\b"#, with: plain, options: .regularExpression) }
        let clubs: [(String, String)] = [
            (#"\b\d{1,2} ?(?:irons?|woods?|hybrids?|metal)\b"#, "club"), (#"\b\d{2} ?degrees?(?: wedge)?\b"#, "club"),
            (#"\b(?:pitching|gap|sand|lob|approach|attack) wedge\b"#, "club"), (#"\b(?:wedge|hybrid|mini driver|fairway wood|long iron|short iron|mid iron)\b"#, "club"),
            (#"\bdriver\b"#, "club drive"), (#"\b(?:fairway|greenside|pot|front|back|left|right) (bunker|trap)\b"#, "$1"),
            (#"\b(?:bunker|sand) (shot|save)\b"#, "from the bunker club"), (#"\bpar (\d)\b"#, " "),
            (#"\bup and down\b"#, "chip on, 1 putt"), (#"\b(?:a )?couple (?:of )?putts\b"#, "2 putts"),
        ]
        for (a, b) in clubs { t = t.replacingOccurrences(of: a, with: b, options: .regularExpression) }
        return t.replacingOccurrences(of: #"[ \t]+"#, with: " ", options: .regularExpression).trimmingCharacters(in: .whitespaces)
    }

    private static let slang: [(String, String)] = [
        ("kitty litter|litter box|cat box", "bunker"), ("cabbage|junk|spinach|salad|gunch|heather|tall grass|long grass|deep stuff", "rough"),
        ("the drink|drink|wet|splash", "water"), ("tee ball", "tee shot"), ("dance ?floor|pin high", "on the green"),
        ("piped|striped|smoked|flushed|pured|crushed|bombed|ripped|roped|nuked|nutted", "hit"),
        ("stiffed|stuffed|stuck|dart|darted|zipped|spun|floated|gouged|muscled|bump and run", "hit"),
        ("yanked|snap hook(?:ed)?|duck hook(?:ed)?|blocked|fanned|toe job|toed|heeled|tugged", "pulled"),
        ("two jacked|2 jacked", "2 putts"), ("three jacked|3 jacked|three whipped|3 whipped", "3 putts"),
    ]

    /// Spoken numbers to digits, golf style: "one fifty" is 150, "one thirty five" 135.
    static func spellNumbers(_ text: String) -> String {
        let units = ["zero": 0, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9]
        let teens = ["ten": 10, "eleven": 11, "twelve": 12, "thirteen": 13, "fourteen": 14, "fifteen": 15, "sixteen": 16, "seventeen": 17, "eighteen": 18, "nineteen": 19]
        let tens = ["twenty": 20, "thirty": 30, "forty": 40, "fourty": 40, "fifty": 50, "sixty": 60, "seventy": 70, "eighty": 80, "ninety": 90]
        var out: [String] = [], words = text.replacingOccurrences(of: #"([,.;!?])"#, with: " $1", options: .regularExpression).split(separator: " ").map(String.init)[...]
        func small(_ w: ArraySlice<String>) -> (Int, Int)? { // value, words used
            guard let a = w.first else { return nil }
            if let t = tens[a] {
                if let b = w.dropFirst().first, let u = units[b], u > 0 { return (t + u, 2) }
                return (t, 1)
            }
            return (teens[a] ?? units[a]).map { ($0, 1) }
        }
        while let word = words.first {
            let next = words.dropFirst().first
            var value: Int?, used = 0
            if (word == "a" || word == "one" || units[word] != nil), next == "hundred" { value = (units[word] ?? 1) * 100; used = 2 }
            else if word == "hundred" { value = 100; used = 1 }
            if let base = value {
                var rest = words.dropFirst(used)
                let and = rest.first == "and" ? 1 : 0
                rest = rest.dropFirst(and)
                if let (v, n) = small(rest) { value = base + v; used += and + n }
            } else if let u = units[word], (1...6).contains(u), let (v, n) = small(words.dropFirst()), v >= 10 { value = u * 100 + v; used = 1 + n }
            else if let (v, n) = small(words) { value = v; used = n }
            if let value { out.append(String(value)); words = words.dropFirst(used) } else { out.append(word); words = words.dropFirst() }
        }
        return out.joined(separator: " ").replacingOccurrences(of: #" ([,.;!?])"#, with: "$1", options: .regularExpression)
    }
}

private extension String {
    func has(_ pattern: String) -> Bool { range(of: pattern, options: .regularExpression) != nil }

    func numbers(_ pattern: String) -> [Int] {
        guard let regex = try? NSRegularExpression(pattern: pattern) else { return [] }
        return regex.matches(in: self, range: NSRange(startIndex..., in: self)).compactMap { m in
            (1..<m.numberOfRanges).lazy.compactMap { Range(m.range(at: $0), in: self) }.first.flatMap { Int(self[$0]) }
        }
    }

    /// Removes the first match and returns its number.
    mutating func take(_ pattern: String) -> Int? {
        guard let n = numbers(pattern).first, let r = range(of: pattern, options: .regularExpression) else { return nil }
        replaceSubrange(r, with: " ")
        return n
    }

    /// "for a 5", "made a bogey" → strokes.
    mutating func takeScore(par: Int) -> Int? {
        let names: [(String, Int)] = [("double eagle|albatross", -3), ("double bogey|double", 2), ("triple bogey|triple", 3), ("quad|quadruple bogey", 4), ("bogey", 1), ("birdie", -1), ("eagle", -2), ("par", 0)]
        for (name, over) in names {
            let p = #"(?:\b(?:for|made|got|with|to make|to save|saved|took|had|it was|scored)\s+)?(?:\b(?:a|an|my|the)\s+)?\b(?:"# + name + #")\b"#
            if let r = range(of: p, options: .regularExpression) { replaceSubrange(r, with: ", "); return par + over }
        }
        if let n = take(#"\b(?:for|made|got|took|scored|total(?: of)?) (?:a |an )?(\d{1,2})\b(?! ?(?:feet|foot|ft|footer|yards?|yds?|putt|out|in\b))"#), (1...15).contains(n) { return n }
        return nil
    }
}
