package kr.gongbang.uma.overlay

/** JS가 보낸 테두리 하나. 좌표는 마지막으로 보낸 프레임 기준 0~1 (@uma/platform OverlayOutline) */
data class OutlineRequest(val x: Double, val y: Double, val w: Double, val h: Double, val required: Boolean, val label: String)
