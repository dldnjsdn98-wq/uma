package com.google.android.datatransport.cct

import com.google.android.datatransport.Encoding
import com.google.android.datatransport.runtime.EncodedDestination

/**
 * ML Kit이 통계의 보낼 곳으로 이름을 참조하는 클래스의 대역(T23). 진짜 라이브러리(transport-backend-cct)는 빌드에서 뺐다.
 * 보낼 주소도 보내는 코드도 없다. 매니페스트에서 전송 창구(TransportBackendDiscovery)도 빼서, 통계는 기록되지 않고 바로
 * 버려진다. 이 클래스가 없으면 ML Kit이 글자 인식을 준비하다 NoClassDefFoundError로 멈춘다.
 */
class CCTDestination private constructor() : EncodedDestination {
    override fun getName() = "disabled"

    override fun getExtras(): ByteArray? = null

    /** ML Kit이 전송 통로를 만들 때 이 형식을 받는지 확인한다(아니면 예외) */
    override fun getSupportedEncodings(): Set<Encoding> = setOf(Encoding.of("proto"), Encoding.of("json"))

    companion object {
        @JvmField
        val INSTANCE = CCTDestination()
    }
}
