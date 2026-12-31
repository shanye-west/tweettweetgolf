import MapKit
import SwiftUI

/// Look over and fix a hole's shots: on the map, in the list, or by describing it.
@available(iOS 18, *)
struct HoleShotsView: View {
    let course: CourseMap
    let store: ShotStore
    @State var index: Int
    let close: () -> Void

    @State private var selected: UUID?
    @State private var story = ""
    @State private var reply: String?
    @State private var camera: MapCameraPosition = .automatic
    @FocusState private var typing: Bool

    private var hole: CourseHole { course.holes[index] }
    private var log: HoleLog { store.round?[hole.number] ?? HoleLog() }

    var body: some View {
        VStack(spacing: 0) {
            header
            if !typing { map.frame(maxHeight: .infinity) }
            list.frame(maxHeight: .infinity)
            talk
        }
        .background(Color.black)
        .onAppear(perform: frameHole)
    }

    private var header: some View {
        HStack {
            step("chevron.left", "Previous hole", -1)
            Spacer()
            VStack(spacing: 0) {
                Text("Hole \(hole.number)").font(.title2.bold())
                Text(count).font(.caption).foregroundStyle(log.missing ?? 0 == 0 ? Color.secondary : .orange)
            }
            .accessibilityElement(children: .combine)
            Spacer()
            step("chevron.right", "Next hole", 1)
            Button("Done", action: close).font(.headline).frame(minWidth: 52, minHeight: 44)
        }
        .padding(.horizontal, 8).padding(.vertical, 4)
    }

    private var count: String {
        "Par \(hole.par) · " + (log.score.map { "\(log.strokes) of \($0) logged" } ?? "\(log.strokes) logged")
    }

    private func step(_ icon: String, _ label: String, _ by: Int) -> some View {
        Button {
            index = (index + by + course.holes.count) % course.holes.count
            selected = nil; reply = nil; story = ""
            withAnimation { frameHole() }
        } label: {
            Image(systemName: icon).font(.title3.bold()).foregroundStyle(.white).frame(width: 44, height: 44).contentShape(Rectangle())
        }
        .accessibilityLabel(label)
    }

    // MARK: Map

    private var map: some View {
        MapReader { proxy in
            Map(position: $camera) {
                MapPolygon(coordinates: hole.green.map(\.coordinate)).foregroundStyle(.green.opacity(0.25)).stroke(.white, lineWidth: 2)
                let spots = log.shots.compactMap(\.spot)
                if spots.count > 1 { MapPolyline(coordinates: spots.map(\.coordinate)).stroke(.white.opacity(0.8), lineWidth: 2) }
                ForEach(Array(log.shots.enumerated()), id: \.element.id) { i, shot in
                    if let spot = shot.spot {
                        Annotation("", coordinate: spot.coordinate) { ShotDot(number: i + 1, selected: shot.id == selected) }
                    }
                }
            }
            .mapStyle(.imagery(elevation: .flat))
            .mapControlVisibility(.hidden)
            .onTapGesture { point in
                guard let id = selected, let c = proxy.convert(point, from: .local) else { return }
                let spot = GeoPoint(lat: c.latitude, lon: c.longitude)
                edit(id) { shot in
                    let first = log.shots.first?.id == id
                    shot.spot = spot
                    // The map doesn't know about trees, so keep them if the player said so.
                    let lie = hole.lie(at: spot, first: first)
                    if !(shot.lie == .trees && lie == .rough) { shot.lie = lie }
                    shot.yards = nil
                    if shot.lie != .green { shot.feet = nil }
                }
            }
            .overlay(alignment: .top) {
                if selected != nil {
                    Text("Tap where this shot was hit from").font(.subheadline.bold()).foregroundStyle(.black)
                        .padding(.horizontal, 12).padding(.vertical, 6).background(.yellow, in: Capsule()).padding(8).allowsHitTesting(false)
                }
            }
        }
    }

    private func frameHole() {
        let d = hole.center.yards(from: hole.tee)
        let meters = (hypot(d.x, d.y) + 60) * 0.9144
        camera = .camera(MapCamera(centerCoordinate: hole.tee.offset(x: d.x / 2, y: d.y / 2).coordinate, distance: meters * 2.4,
                                   heading: hole.tee.bearing(to: hole.center), pitch: 0))
    }

    // MARK: List

    private var list: some View {
        List {
            if let gap = log.gap {
                HStack {
                    Text(gap).font(.subheadline).foregroundStyle(.orange)
                    Spacer()
                    if let missing = log.missing, missing > 0, log.shots.last?.lie == .green {
                        Button("Add \(missing) putt\(missing == 1 ? "" : "s")") {
                            store.update(hole.number) { log in for _ in 0..<missing { log.shots.append(Shot(lie: .green)) } }
                        }
                        .buttonStyle(.borderedProminent).font(.subheadline)
                    }
                }
            }
            ForEach(Array(log.shots.enumerated()), id: \.element.id) { i, shot in
                VStack(alignment: .leading, spacing: 10) {
                    Button { withAnimation { selected = selected == shot.id ? nil : shot.id } } label: {
                        HStack(spacing: 10) {
                            ShotDot(number: i + 1, selected: shot.id == selected)
                            Text(shot.summary(on: hole).capitalizedFirst).foregroundStyle(.white)
                            Spacer()
                            if shot.spot != nil { Image(systemName: "mappin").foregroundStyle(.secondary).accessibilityLabel("On the map") }
                        }
                        .frame(minHeight: 32).contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    if shot.id == selected { editor(shot) }
                }
            }
            .onDelete { at in store.update(hole.number) { $0.shots.remove(atOffsets: at) } }
            .onMove { from, to in store.update(hole.number) { $0.shots.move(fromOffsets: from, toOffset: to) } }
            Button { add() } label: { Label("Add a shot", systemImage: "plus") }
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
    }

    private func add() {
        let shot = Shot(lie: log.shots.isEmpty ? .tee : nil)
        store.update(hole.number) { $0.shots.append(shot) }
        selected = shot.id
    }

    private func editor(_ shot: Shot) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 6) {
                    ForEach(Lie.allCases, id: \.self) { lie in
                        chip(lie.name, on: shot.lie == lie) {
                            edit(shot.id) { $0.lie = lie; if lie == .green { $0.yards = nil } else if lie != .fringe { $0.feet = nil } }
                        }
                    }
                }
            }
            HStack {
                if shot.lie == .green || shot.feet != nil {
                    FeetChips(feet: shot.feet) { feet in edit(shot.id) { $0.feet = feet } }
                } else if shot.lie != .tee {
                    Stepper("\(shot.distance(on: hole).map { "\($0) yards" } ?? "Distance not set")",
                            onIncrement: { nudge(shot, 5) }, onDecrement: { nudge(shot, -5) })
                }
            }
            HStack {
                Toggle("Penalty", isOn: Binding(get: { shot.penalty > 0 }, set: { on in edit(shot.id) { $0.penalty = on ? 1 : 0 } })).fixedSize()
                Spacer()
                Button("Delete", role: .destructive) { store.update(hole.number) { $0.shots.removeAll { $0.id == shot.id } }; selected = nil }
                    .buttonStyle(.bordered)
            }
        }
        .font(.subheadline)
        .padding(.bottom, 6)
    }

    private func nudge(_ shot: Shot, _ by: Int) {
        edit(shot.id) { $0.yards = max(1, (shot.distance(on: hole) ?? 145) + by) }
    }

    private func edit(_ id: UUID, _ change: (inout Shot) -> Void) {
        store.update(hole.number) { log in
            guard let i = log.shots.firstIndex(where: { $0.id == id }) else { return }
            change(&log.shots[i])
            log.shots[i].described = false
        }
    }

    // MARK: Describe it

    private var talk: some View {
        VStack(alignment: .leading, spacing: 6) {
            if let reply { Text(reply).font(.subheadline).foregroundStyle(.yellow).frame(maxWidth: .infinity, alignment: .leading) }
            HStack {
                TextField("Drive right rough, 150, on, 2 putts", text: $story, axis: .vertical)
                    .focused($typing).lineLimit(1...3).submitLabel(.done).textFieldStyle(.roundedBorder)
                    .onChange(of: story) { _, text in if text.contains("\n") { story = text.replacingOccurrences(of: "\n", with: ""); save() } }
                    .accessibilityLabel("Describe the hole")
                if !story.isEmpty { Button("Save", action: save).buttonStyle(.borderedProminent) }
            }
            if reply == nil {
                Text("Type, tap the keyboard's microphone, or say “Hey Siri, log my hole in Tweet Tweet.”").font(.caption).foregroundStyle(.secondary)
            }
        }
        .padding(.horizontal).padding(.vertical, 10)
        .background(Color(white: 0.1))
    }

    private func save() {
        guard !story.trimmingCharacters(in: .whitespaces).isEmpty else { typing = false; return }
        if let heard = store.describe(story, hole: hole.number, course: course) {
            reply = ShotTalk.reply(heard, on: course)
            story = ""; typing = false; selected = nil
        } else {
            reply = "I couldn't find any shots in that."
        }
    }

    private func chip(_ text: String, on: Bool, _ action: @escaping () -> Void) -> some View { Chip(text: text, on: on, action: action) }
}

struct Chip: View {
    let text: String
    var on = false
    let action: () -> Void
    var body: some View {
        Button(action: action) {
            Text(text).font(.subheadline.bold()).foregroundStyle(on ? .black : .white).fixedSize()
                .padding(.horizontal, 12).frame(minWidth: 40, minHeight: 40)
                .background(on ? Color.yellow : Color(white: 0.25), in: Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

/// First-putt length: GPS can't measure it, so it's one tap.
struct FeetChips: View {
    var feet: Int?
    let pick: (Int) -> Void
    static let choices = [3, 5, 8, 10, 15, 20, 30, 40, 60]
    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 6) {
                if let feet, !Self.choices.contains(feet) { Chip(text: "\(feet) ft", on: true) { pick(feet) } }
                ForEach(Self.choices, id: \.self) { n in
                    Chip(text: "\(n) ft", on: feet == n) { pick(n) }.accessibilityLabel("\(n) feet")
                }
            }
        }
    }
}

struct ShotDot: View {
    let number: Int
    var selected = false
    var body: some View {
        Text("\(number)").font(.system(size: 12, weight: .bold)).foregroundStyle(.black).frame(width: 22, height: 22)
            .background(selected ? Color.yellow : .white, in: Circle()).overlay(Circle().stroke(.black, lineWidth: 1))
            .accessibilityLabel("Shot \(number)")
    }
}

private extension String { var capitalizedFirst: String { prefix(1).uppercased() + dropFirst() } }
