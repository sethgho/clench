#if os(macOS)
import AppKit
import Carbon.HIToolbox
import ClenchKit

/// The system-wide shortcuts, registered as Carbon hot keys. A hot key
/// reports both its press and its release, which is what lets a shortcut be
/// held to read.
@MainActor
final class HotKeys {
    enum Action: UInt32, CaseIterable {
        case read = 1
        case catchClipboard = 2
    }

    var onPress: (Action) -> Void = { _ in }
    var onRelease: (Action) -> Void = { _ in }

    /// The system's answer for each shortcut that could not be registered.
    private(set) var failures: [Action: OSStatus] = [:]

    private var refs: [Action: EventHotKeyRef] = [:]
    private var handler: EventHandlerRef?
    private static let signature: OSType = 0x434C_4E43 // "CLNC"

    /// Registers `key` for `action`, replacing what was registered before.
    /// Returns whether the system took it.
    @discardableResult
    func register(_ action: Action, _ key: GlobalHotKey) -> Bool {
        installHandler()
        unregister(action)
        var ref: EventHotKeyRef?
        let id = EventHotKeyID(signature: Self.signature, id: action.rawValue)
        let status = RegisterEventHotKey(
            UInt32(key.keyCode), Self.carbonModifiers(key.modifiers), id,
            GetEventDispatcherTarget(), OptionBits(kEventHotKeyExclusive), &ref)
        if status == noErr, let ref {
            refs[action] = ref
            failures[action] = nil
            return true
        }
        failures[action] = status
        return false
    }

    func unregister(_ action: Action) {
        if let ref = refs.removeValue(forKey: action) { UnregisterEventHotKey(ref) }
    }

    func unregisterAll() {
        Action.allCases.forEach(unregister)
    }

    private func installHandler() {
        guard handler == nil else { return }
        let types = [
            EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed)),
            EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyReleased)),
        ]
        InstallEventHandler(
            GetEventDispatcherTarget(),
            { _, event, context in
                guard let event, let context else { return OSStatus(eventNotHandledErr) }
                var id = EventHotKeyID()
                let status = GetEventParameter(
                    event, EventParamName(kEventParamDirectObject), EventParamType(typeEventHotKeyID),
                    nil, MemoryLayout<EventHotKeyID>.size, nil, &id)
                guard status == noErr, id.signature == HotKeys.signature else { return OSStatus(eventNotHandledErr) }
                let pressed = GetEventKind(event) == UInt32(kEventHotKeyPressed)
                let raw = id.id
                let address = UInt(bitPattern: context)
                // Carbon delivers hot keys on the main run loop.
                MainActor.assumeIsolated {
                    guard let pointer = UnsafeRawPointer(bitPattern: address) else { return }
                    let keys = Unmanaged<HotKeys>.fromOpaque(pointer).takeUnretainedValue()
                    guard let action = Action(rawValue: raw) else { return }
                    if pressed { keys.onPress(action) } else { keys.onRelease(action) }
                }
                return noErr
            },
            types.count, types, Unmanaged.passUnretained(self).toOpaque(), &handler)
    }

    private static func carbonModifiers(_ modifiers: KeyBinding.Modifiers) -> UInt32 {
        var mask = 0
        if modifiers.contains(.control) { mask |= controlKey }
        if modifiers.contains(.option) { mask |= optionKey }
        if modifiers.contains(.shift) { mask |= shiftKey }
        if modifiers.contains(.command) { mask |= cmdKey }
        return UInt32(mask)
    }
}

extension GlobalHotKey {
    /// The shortcut a key press makes; nil for a press of modifiers alone.
    init?(event: NSEvent) {
        var modifiers: KeyBinding.Modifiers = []
        if event.modifierFlags.contains(.control) { modifiers.insert(.control) }
        if event.modifierFlags.contains(.option) { modifiers.insert(.option) }
        if event.modifierFlags.contains(.shift) { modifiers.insert(.shift) }
        if event.modifierFlags.contains(.command) { modifiers.insert(.command) }
        let label: String
        if let name = GlobalHotKey.name(forKeyCode: event.keyCode) {
            label = name
        } else if let typed = event.charactersIgnoringModifiers?.uppercased(), typed.count == 1,
                  typed.unicodeScalars.allSatisfy({ $0.properties.generalCategory != .control && $0.properties.generalCategory != .privateUse }) {
            label = typed
        } else {
            return nil
        }
        self.init(keyCode: event.keyCode, modifiers: modifiers, keyLabel: label)
    }
}

extension KeyBinding {
    private static let namedKeyCodes: [UInt16: String] = [
        49: space, 36: `return`, 76: `return`, 53: escape, 48: tab, 51: delete,
        126: up, 125: down, 123: left, 124: right,
    ]

    /// The reader binding a key event makes; nil for keys that cannot be
    /// bound.
    init?(event: NSEvent) {
        var key = Self.namedKeyCodes[event.keyCode]
        if key == nil {
            let text = event.charactersIgnoringModifiers?.lowercased() ?? ""
            guard text.count == 1, text.unicodeScalars.allSatisfy({
                $0.properties.generalCategory != .control && $0.properties.generalCategory != .privateUse
                    && $0.properties.generalCategory != .unassigned
            }) else { return nil }
            key = text
        }
        guard let key else { return nil }
        var modifiers: Modifiers = []
        if event.modifierFlags.contains(.control) { modifiers.insert(.control) }
        if event.modifierFlags.contains(.option) { modifiers.insert(.option) }
        if event.modifierFlags.contains(.shift) { modifiers.insert(.shift) }
        if event.modifierFlags.contains(.command) { modifiers.insert(.command) }
        self.init(key: key, modifiers: modifiers)
    }
}
#endif
